// A quick accessibility check to paste into the browser console (or run from a test browser) on any page:
// buttons and links without a name, form fields without a label, small tap targets, and text contrast.
// It looks only at what is visible now, so open each screen (and each theme) and run it again.
(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !e.closest("[hidden],[inert],dialog:not([open])"); };
  const name = (e) => (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") && document.getElementById(e.getAttribute("aria-labelledby"))?.textContent || e.textContent || e.title || e.getAttribute("alt") || e.querySelector?.("img[alt]")?.alt || "").trim();
  const id = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${e.className && typeof e.className === "string" ? `.${e.className.trim().split(/\s+/).slice(0, 2).join(".")}` : ""} "${(e.textContent || e.value || "").trim().slice(0, 30)}"`;
  const out = { noName: [], noLabel: [], small: [], contrast: [] };
  for (const e of document.querySelectorAll("button, a[href], [role=button], [role=tab]")) if (vis(e) && !name(e)) out.noName.push(id(e));
  for (const e of document.querySelectorAll("input:not([type=hidden]), select, textarea")) {
    if (!vis(e)) continue;
    const ok = e.labels?.length || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.title;
    if (!ok) out.noLabel.push(id(e));
  }
  for (const e of document.querySelectorAll("button, a[href], input, select, [role=button], [role=tab], summary")) {
    if (!vis(e)) continue;
    const r = e.getBoundingClientRect();
    const inline = e.tagName === "A" && getComputedStyle(e).display === "inline" && e.closest("p, li, small, dd");
    if (!inline && (r.width < 24 || r.height < 24)) out.small.push(`${id(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const rgb = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 1]; const k = c.startsWith("color(srgb") ? 255 : 1; const a = c.includes("/") ? m[3] : c.startsWith("color(") ? 1 : m[3]; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: a ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (e) => { let n = e; const layers = []; while (n && n.nodeType === 1) { const s = getComputedStyle(n); if (s.backgroundImage !== "none" && !/gradient/.test(s.backgroundImage)) return null; const c = rgb(s.backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 1) break; } n = n.parentElement; } let base = { r: 255, g: 255, b: 255 }; for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) }; return base; };
  const seen = new Set();
  for (const e of document.querySelectorAll("body *")) {
    if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(e);
    if (parseFloat(s.opacity) < 1) continue;
    const bg = bgOf(e); if (!bg) continue;
    const fg = rgb(s.color);
    const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [a, b] = [lum(f), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio < need) { const k = id(e); if (!seen.has(k)) { seen.add(k); out.contrast.push(`${k} ${ratio.toFixed(2)} (needs ${need})`); } }
  }
  return out;
})();
