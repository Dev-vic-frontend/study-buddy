// "My study sets": saved to the student's account in Supabase, so they're there on any device.
import * as auth from "./auth.js";

const LIST_FIELDS = "id,title,pages,updated_at,quick:study->backup,srs:progress->srs,total:progress->total,mastered:progress->mastered,exam_date:progress->plan->>examDate,files:progress->files";

export const available = () => auth.enabled() && Boolean(auth.user());

export async function list() {
  return (await auth.rest(`study_sets?select=${LIST_FIELDS}&order=updated_at.desc&limit=100`)) || [];
}

/** Everything the progress page needs, for every saved set. */
export async function progressList() {
  return (await auth.rest("study_sets?select=id,title,updated_at,total:progress->total,srs:progress->srs,mastered:progress->mastered,exams:progress->exams,exam_date:progress->plan->>examDate&order=updated_at.desc&limit=100")) || [];
}

export async function open(id) {
  const rows = await auth.rest(`study_sets?id=eq.${encodeURIComponent(id)}&select=*`);
  const r = rows?.[0];
  if (!r) throw new Error("This study set isn't there any more.");
  const p = r.progress || {};
  return {
    id: r.id, title: r.title, text: r.doc_text, pages: r.pages, truncatedAt: r.truncated_at,
    set: r.study, chat: p.chat || [], mastered: p.mastered || [], best: p.best ?? null,
    ...(p.srs ? { srs: p.srs } : {}), exams: p.exams || [], plan: p.plan || null, papers: p.papers || [], ...(p.files ? { files: p.files } : {}),
  };
}

const progressOf = (s) => ({
  chat: s.chat || [], mastered: s.mastered || [], best: s.best ?? null,
  srs: s.srs || null, total: s.set?.flashcards?.length || 0, exams: (s.exams || []).slice(-20),
  plan: s.plan || null, files: s.files || null, papers: (s.papers || []).slice(0, 6),
});

/** Saves a new study set and returns its id. */
export async function add(s) {
  const rows = await auth.rest("study_sets?select=id", {
    method: "POST",
    prefer: "return=representation",
    body: {
      title: (s.title || "Untitled").slice(0, 300), pages: s.pages || 0, truncated_at: s.truncatedAt || null,
      doc_text: s.text, study: s.set, progress: progressOf(s),
    },
  });
  return rows?.[0]?.id;
}

export const saveProgress = (s) => auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, { method: "PATCH", body: { progress: progressOf(s) } });

export const replaceSet = (s) => auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, { method: "PATCH", body: { study: s.set, progress: progressOf(s) } });

/** A course got more files: its text, pages and study set all change. */
export const replaceDoc = (s) => auth.rest(`study_sets?id=eq.${encodeURIComponent(s.id)}`, {
  method: "PATCH",
  body: { title: (s.title || "Untitled").slice(0, 300), pages: s.pages || 0, truncated_at: null, doc_text: s.text, study: s.set, progress: progressOf(s) },
});

export const remove = (id) => auth.rest(`study_sets?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
