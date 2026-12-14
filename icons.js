/* Shows line icons (from icons.svg) wherever the app writes an emoji, so the
   whole app uses one clean icon style. It also runs on parts of the page that
   the app adds later. What people type in class chat is left as it is. */
(function () {
  "use strict";
  // emoji -> icon name, plus an optional colour class. "" means drop the emoji.
  const MAP = {
    "✅": "check ok", "✔": "check ok", "❌": "cross bad", "✗": "x bad", "⚠": "alert warn", "🟡": "half warn",
    "📝": "notepad", "📋": "notepad", "📄": "file", "✏": "pencil", "✍": "pencil", "📅": "calendar",
    "📚": "library", "📘": "book", "📖": "book", "🎓": "cap", "🧑‍🏫": "cap", "💬": "chat",
    "💡": "bulb", "🎯": "target", "📊": "chart", "🧮": "calculator", "🎬": "video", "🌍": "globe",
    "🔊": "volume", "⚔": "swords", "🔥": "flame fire", "✨": "sparkles", "🌟": "sparkles", "⭐": "star",
    "📲": "share", "📱": "phone", "🧪": "flask", "🏆": "trophy", "⏱": "timer", "⏰": "alarm",
    "📷": "camera", "📸": "camera", "🎉": "party", "🔮": "trend", "🧠": "brain", "⏹": "stop",
    "🔑": "key", "📤": "upload", "⬆": "upload", "🔒": "lock", "⚡": "zap", "🎧": "headphones",
    "🎤": "mic", "🤔": "help", "👋": "smile", "🙂": "smile", "😎": "smile", "😕": "frown", "😟": "frown",
    "🥇": "medal gold", "🥈": "medal silver", "🥉": "medal bronze", "🔔": "bell", "🔁": "repeat",
    "🧑": "user", "👥": "users", "🤝": "users", "🏫": "school", "📌": "pin", "🤖": "bot",
    "📢": "megaphone", "💾": "save", "🔗": "link", "⏸": "pause", "▶": "play", "📴": "wifi-off",
    "📶": "wifi", "🌿": "leaf", "🌱": "leaf", "🍀": "leaf", "🚀": "rocket", "☕": "coffee", "➕": "plus",
    "🚩": "flag", "🏁": "flag", "🏠": "home", "🗑": "trash", "✂": "scissors", "🔀": "shuffle",
    "🃏": "cards", "🖼": "image", "🌙": "moon", "😴": "moon", "📨": "mail", "📧": "mail", "🔎": "search",
    "💰": "wallet", "💸": "wallet", "🔧": "wrench", "🎁": "gift", "🧩": "puzzle", "☁": "cloud",
    "⌨": "keyboard", "⬜": "square", "⬇": "download", "ℹ": "info", "🆕": "sparkles",
    "⏳": "hourglass", "⌛": "hourglass", "📈": "trend", "🗺": "map", "🤫": "volume-x", "❓": "help", "🎙": "mic",
    "🗓": "calendar", "🎞": "video", "🩹": "bandage", "🗂": "folder", "💯": "star", "🏅": "medal gold", "😉": "smile",
    "✋": "hand", "❤": "heart", "🩸": "droplet", "💧": "droplet", "🦠": "microscope", "🔬": "microscope", "🫁": "heart",
    "🧬": "dna", "☀": "sun", "🔄": "refresh", "⚗": "flask", "🧲": "magnet", "➗": "calculator", "⚖": "scale",
    "🏛": "landmark", "💻": "laptop", "🍎": "leaf", "🪜": "trend", "📗": "book", "📙": "book", "📕": "book",
    "📒": "notepad", "📓": "notepad", "📔": "notepad",
    "☰": "menu", "↗": "external", "↩": "reply", "↪": "reply", "★": "star", "☆": "star",
    "😏": "", "😩": "", "👇": "", "👉": "", "💪": "",
  };
  const keys = Object.keys(MAP).sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const RE = new RegExp(`(?:${keys.join("|")})\\uFE0F?`, "gu");
  const TEST = new RegExp(RE.source, "u");
  const SKIP = "script,style,textarea,noscript,code,pre,svg,[contenteditable],[data-emoji],.rm-body";
  const STRIP = "option,title";
  const NS = "http://www.w3.org/2000/svg";

  function icon(spec) {
    const [name, tone] = spec.split(" ");
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", `i i-${name}${tone ? ` i-${tone}` : ""}`);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const use = document.createElementNS(NS, "use");
    use.setAttribute("href", `/icons.svg#${name}`);
    svg.append(use);
    return svg;
  }

  function fixText(node) {
    const text = node.nodeValue;
    if (!text || !TEST.test(text)) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    if (parent.closest(STRIP)) { node.nodeValue = text.replace(RE, "").replace(/^\s+/, ""); return; }
    const frag = document.createDocumentFragment();
    let last = 0;
    text.replace(RE, (m, at) => {
      if (at > last) frag.append(text.slice(last, at));
      const spec = MAP[m.replace(/️$/, "")];
      if (spec) frag.append(icon(spec));
      last = at + m.length;
      // a dropped emoji also drops the space before it ("slides 👇" -> "slides")
      if (!spec && frag.lastChild && frag.lastChild.nodeType === 3) frag.lastChild.nodeValue = frag.lastChild.nodeValue.replace(/\s+$/, "");
      return m;
    });
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }

  function scan(root) {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (TEST.test(n.nodeValue)) found.push(n);
    found.forEach(fixText);
  }

  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") fixText(m.target);
      else m.addedNodes.forEach(scan);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  if (document.body) scan(document.body);
  document.addEventListener("DOMContentLoaded", () => scan(document.body));
  window.sbIcon = icon;
})();
