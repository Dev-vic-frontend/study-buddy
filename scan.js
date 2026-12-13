// Photos of notes and scanned PDF pages: shrink each page to a small JPEG in the browser,
// then send a few at a time to /api/read, where the AI writes out the text.
// If no AI can read them (all busy, or the day's limit is used), the browser reads them itself
// with Tesseract (free text recognition that runs on the student's own device, no AI needed).

export const MAX_SCAN_PAGES = 50; // picture pages read per study set
const BATCH = 4; // pages per request (matches the server)
const MAX_SIDE = 1600; // px: enough for small handwriting, small enough to send quickly
const QUALITY = 0.72;

export const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);

function canvasToBase64(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error("encode"));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      resolve(btoa(bin));
    }, "image/jpeg", QUALITY));
}

function fit(w, h) {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** A photo file -> { data, mimeType } (turned upright, shrunk, JPEG). */
export async function photoToPage(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older browsers: fall back to an <img>.
    bmp = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(/\.hei[cf]$/i.test(file.name) ? "heic" : "image"));
      img.src = URL.createObjectURL(file);
    });
  }
  const [w, h] = fit(bmp.width, bmp.height);
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return { data: await canvasToBase64(c), mimeType: "image/jpeg" };
}

/** A PDF.js page -> { data, mimeType }. */
export async function pdfPageToPage(page) {
  const base = page.getViewport({ scale: 1 });
  const [w] = fit(base.width * 2, base.height * 2);
  const viewport = page.getViewport({ scale: w / base.width });
  const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) });
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return { data: await canvasToBase64(c), mimeType: "image/jpeg" };
}

/* ---------------- reading pages on the device (no AI) ---------------- */
const OCR_SCRIPT = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js";
let ocr = null;
function ocrWorker() {
  ocr ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = OCR_SCRIPT;
    s.crossOrigin = "anonymous";
    s.onload = () => window.Tesseract.createWorker("eng").then(resolve, reject);
    s.onerror = () => reject(new Error("ocr-load"));
    document.head.append(s);
  });
  ocr.catch(() => { ocr = null; });
  return ocr;
}
/** Reads the words in one page image on this device. Slower than the AI and weak with handwriting. */
export async function readOnDevice(image) {
  const w = await ocrWorker();
  const { data } = await w.recognize(`data:${image.mimeType};base64,${image.data}`);
  return (data.text || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
/** True when the AI can't read pages right now but the device can: busy, down, not set up or the day's limit used. */
const aiUnavailable = (err) => !err.status || err.status === 429 || err.status === 501 || err.status >= 500;

/**
 * Sends the pages to the AI a few at a time (two requests at once). If the AI can't read them,
 * the rest are read on the device instead (onDevice() is called once when that starts).
 * getPage(i) returns a promise for page i's image, so only a few images are in memory.
 * onProgress(done, total) after each batch. Returns the text of every page, in order.
 */
export async function readPages(count, getPage, { title, fetcher, onProgress = () => {}, onDevice = () => {} }) {
  const texts = new Array(count).fill("");
  let local = false;
  const batches = [];
  for (let i = 0; i < count; i += BATCH) batches.push([i, Math.min(count, i + BATCH)]);
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const [a, b] = batches[next++];
      const images = [];
      for (let i = a; i < b; i++) images.push(await getPage(i));
      let pages = null;
      if (!local) {
        try {
          const res = await fetcher("/api/read", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, images }),
          });
          const body = await res.json().catch(() => ({ error: res.status === 413 ? "These photos are too big. Try fewer at a time." : "The server sent an unexpected answer. Please try again." }));
          if (!res.ok || body.error) throw Object.assign(new Error(body.error || "That didn't work this time. Please try again."), { body, status: res.status });
          pages = body.pages;
        } catch (err) {
          if (!aiUnavailable(err)) throw err; // e.g. not signed in, or a bad picture
          console.warn("AI can't read the pages, reading them on this device:", err.message);
          if (!local) { local = true; onDevice(err); }
        }
      }
      if (!pages) {
        pages = [];
        for (const img of images) pages.push(await readOnDevice(img));
      }
      pages.forEach((t, k) => { texts[a + k] = t; });
      done += b - a;
      onProgress(done, count);
    }
  };
  await Promise.all([worker(), worker()]);
  texts.onDevice = local;
  return texts;
}

/**
 * Joins a PDF page's text pieces (from pdf.js getTextContent) into text, keeping powers and
 * subscripts: a small piece written higher than the text before it becomes "^2" (so x² stays
 * x^2 and doesn't turn into x2), a small lowered one becomes "_1".
 */
export function pageText(items) {
  let out = "";
  let base = null; // the last normal-size piece on this line: { y, h }
  for (const it of items) {
    let s = it.str ?? "";
    const t = it.transform || [0, 0, 0, 0, 0, 0];
    const h = Math.hypot(t[2], t[3]) || it.height || 0;
    const y = t[5];
    const word = s.trim();
    if (word && base && h > 0 && h < base.h * 0.85 && Math.abs(y - base.y) < base.h && word.length <= 12) {
      const wrapped = word.length > 1 ? `(${word})` : word;
      if (y > base.y + base.h * 0.18) { out = out.replace(/[ \t]+$/, ""); s = `^${wrapped}`; }
      else if (y < base.y - base.h * 0.08) { out = out.replace(/[ \t]+$/, ""); s = `_${wrapped}`; }
    } else if (word) {
      base = { y, h };
    }
    out += s + (it.hasEOL ? "\n" : " ");
    if (it.hasEOL) base = null;
  }
  return out.replace(/[ \t]+/g, " ").trim();
}
