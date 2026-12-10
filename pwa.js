// Install Study Buddy as an app, and work offline. Used by the home page and the app.
//  - Starts the offline helper (sw.js).
//  - Shows every [data-install] button when the phone or computer can install the app.
//    Android and computers get the browser's own install window; iPhones get the steps.
//  - Shows every [data-offline-note] while there's no internet.
(function () {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }

  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ua = navigator.userAgent;
  const iPhone = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let prompt = null; // the browser's install window, kept until a button is pressed

  function syncButtons() {
    const can = !installed() && (prompt || iPhone);
    for (const b of document.querySelectorAll("[data-install]")) b.hidden = !can;
    for (const n of document.querySelectorAll("[data-installed]")) n.hidden = !installed();
  }

  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // use our own button instead of the browser's banner
    prompt = e;
    syncButtons();
  });
  addEventListener("appinstalled", () => {
    prompt = null;
    syncButtons();
  });

  function iPhoneSteps() {
    let d = document.getElementById("install-dlg");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "install-dlg";
      d.className = "install-dlg";
      d.setAttribute("aria-labelledby", "install-title");
      const safari = !/CriOS|FxiOS|EdgiOS/.test(ua);
      d.innerHTML = `
        <h2 id="install-title">Add Study Buddy to your home screen</h2>
        ${safari ? "" : '<p class="install-tip">First open this page in <b>Safari</b>. iPhones only add apps from Safari.</p>'}
        <ol>
          <li>Tap the <b>Share</b> button <span class="install-ico" aria-hidden="true">⬆️</span> at the bottom of Safari.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b> <span class="install-ico" aria-hidden="true">➕</span>.</li>
          <li>Tap <b>Add</b>. Study Buddy is now on your home screen, and your saved study sets work offline.</li>
        </ol>
        <form method="dialog"><button class="btn">Got it</button></form>`;
      document.body.append(d);
    }
    d.showModal();
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest?.("[data-install]");
    if (!b) return;
    if (!prompt) return iPhoneSteps();
    const p = prompt;
    prompt = null;
    p.prompt();
    await p.userChoice.catch(() => null);
    syncButtons();
  });

  function syncOnline() {
    const off = navigator.onLine === false;
    document.documentElement.classList.toggle("is-offline", off);
    for (const n of document.querySelectorAll("[data-offline-note]")) n.hidden = !off;
  }
  addEventListener("online", syncOnline);
  addEventListener("offline", syncOnline);
  document.addEventListener("DOMContentLoaded", () => { syncButtons(); syncOnline(); });
})();
