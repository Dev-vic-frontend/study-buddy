// "Explain my mistake": a button under a wrong quiz or exam answer. The AI explains simply why
// the answer isn't right, then gives a similar question to try straight away.

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) if (k != null && k !== "") n.append(k);
  return n;
};

const MAX_TEXT = 150_000; // enough of the document for the explanation, and quicker to send
const done = new Map(); // answers already explained on this page: no second AI call for the same mistake

/**
 * o: { fetcher, getState, onNeedSignIn(body), onUsed() }
 * q: { kind: "mcq"|"tf"|"short", question, options?, correct, picked, explanation }
 * Returns an element: the button, and the explanation once asked for.
 */
export function explainBox(o, q) {
  const key = JSON.stringify([q.question, q.picked]);
  const box = el("div", { className: "xm" });
  const btn = el("button", { type: "button", className: "btn btn-ghost btn-sm xm-btn", textContent: "🤔 Explain my mistake" });
  btn.addEventListener("click", () => ask());
  box.append(btn);

  const show = (r) => {
    const body = el("div", { className: "xm-card", role: "status" },
      el("div", { className: "xm-title", textContent: "💡 Here's what happened" }),
      ...r.explanation.split(/\n{2,}|\n(?=\d+\.\s)/).map((p) => el("p", { textContent: p.trim() })),
      r.demo ? el("p", { className: "xm-muted", textContent: "🧪 Demo mode: connect the AI for a real explanation and a similar question." }) : "");
    if (r.similar) body.append(similarQuestion(r.similar));
    box.replaceChildren(body);
  };

  async function ask() {
    btn.disabled = true;
    btn.textContent = "Thinking…";
    const st = o.getState();
    let data;
    try {
      const res = await o.fetcher("/api/explain", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: st.title, text: (st.text || "").slice(0, MAX_TEXT), ...q }),
      });
      data = await res.json().catch(() => ({ error: "The server sent an unexpected answer. Please try again." }));
      if (!res.ok && !data.error) data.error = "That didn't work this time. Please try again in a moment.";
    } catch {
      data = { error: "Couldn't reach the server. Check your internet connection." };
    }
    if (data.error) {
      btn.disabled = false;
      btn.textContent = "🤔 Explain my mistake";
      const msg = o.onNeedSignIn(data) ? "Please sign in first, then try again." : data.error;
      box.querySelector(".xm-err")?.remove();
      box.append(el("p", { className: "xm-err", role: "alert", textContent: `⚠️ ${msg}` }));
      return;
    }
    done.set(key, data);
    if (!data.demo) o.onUsed?.();
    show(data);
  }

  if (done.has(key)) show(done.get(key));
  return box;
}

/** A one-question quiz: pick an answer and see if it's right. */
function similarQuestion(s) {
  const wrap = el("div", { className: "xm-try" },
    el("div", { className: "xm-title", textContent: "🎯 Now try a similar one" }),
    el("p", { className: "xm-q", textContent: s.question }));
  const opts = el("div", { className: "options" });
  const result = el("div");
  const buttons = s.options.map((o, k) => {
    const b = el("button", { type: "button", className: "opt" }, el("span", { className: "letter", textContent: "ABCD"[k] }), el("span", { textContent: o }));
    b.addEventListener("click", () => {
      buttons.forEach((x, j) => {
        x.disabled = true;
        if (j === s.answer_index) x.classList.add("correct");
        else if (j === k) x.classList.add("wrong");
      });
      const right = k === s.answer_index;
      result.replaceChildren(el("div", { className: "explain " + (right ? "good" : "bad") },
        el("strong", { textContent: right ? "✅ You've got it now! " : "❌ Not yet. " }), s.explanation));
    });
    return b;
  });
  opts.append(...buttons);
  wrap.append(opts, result);
  return wrap;
}
