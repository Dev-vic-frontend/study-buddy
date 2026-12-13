// Exam prep for secondary school students around the world (JAMB, WAEC, KCSE, Matric, A Level, SAT, JEE, IB…): practice
// multiple-choice questions in the style of the exam, written by the AI. They are practice
// questions, never presented as real past questions. Reached through POST /api/questions
// with { mode: "prep", exam, subjects: [..], count, topic?, language? }.
// Each request uses 1 of the day's AI questions (the "chat" allowance), only when it works.
import { MODEL, claude, fail, isDemo, json, provider } from "./_lib.js";
import { GeminiError, geminiStudySet } from "./_gemini.js";
import { guard } from "./_quota.js";
import { MATH_RULES } from "./_math.js";
import { LANGUAGES } from "./_summary.js";

// [what the exam is, who writes it]: the AI matches its syllabus, standard and style.
export const PREP_EXAMS = {
  jamb: ["the JAMB UTME (Unified Tertiary Matriculation Examination, a computer-based test)", "Nigerian senior secondary school (SS1-SS3) students"],
  waec: ["the WAEC WASSCE (West African Senior School Certificate Examination) objective paper", "senior secondary school students in Nigeria, Sierra Leone, Liberia and The Gambia"],
  neco: ["the NECO SSCE (National Examinations Council Senior School Certificate Examination) objective paper", "Nigerian senior secondary school (SS1-SS3) students"],
  gce: ["the GCE (WAEC/NECO General Certificate Examination for private candidates) objective paper", "Nigerian senior secondary school (SS1-SS3) level candidates"],
  putme: ["a Nigerian university Post-UTME screening test", "Nigerian students seeking university admission"],
  wassce_gh: ["the WASSCE (West African Senior School Certificate Examination) objective paper, Ghana syllabus", "Ghanaian senior high school (SHS 1-3) students"],
  kcse: ["the KCSE (Kenya Certificate of Secondary Education)", "Kenyan secondary school students (CBC senior school / Form 4)"],
  uace: ["the UACE (Uganda Advanced Certificate of Education, A Level)", "Ugandan Senior 5 and 6 students"],
  acsee: ["the ACSEE (Advanced Certificate of Secondary Education Examination, A Level)", "Tanzanian Form 5 and 6 students"],
  nsc: ["the South African National Senior Certificate (NSC, Matric), CAPS curriculum", "South African Grade 12 learners"],
  zimsec: ["the ZIMSEC A Level examinations", "Zimbabwean Form 5 and 6 (Lower and Upper Sixth) students"],
  alevel: ["UK A Level examinations (AQA, Edexcel and OCR specifications)", "Year 12 and 13 students in England, Wales and Northern Ireland"],
  gcse: ["UK GCSE examinations (AQA, Edexcel and OCR specifications)", "Year 10 and 11 students in England, Wales and Northern Ireland"],
  highers: ["SQA Higher examinations", "S5 and S6 students in Scotland"],
  leaving: ["the Irish Leaving Certificate (Higher Level)", "Fifth and Sixth Year students in Ireland"],
  sat: ["the digital SAT (College Board)", "high school students applying to US universities"],
  act: ["the ACT", "high school students applying to US universities"],
  ap: ["Advanced Placement (AP) exams (College Board)", "US high school students taking college-level courses"],
  jee: ["JEE Main (Joint Entrance Examination, NTA), based on the NCERT Class 11 and 12 syllabus", "Indian Class 11 and 12 students applying to engineering colleges"],
  neet: ["NEET UG (National Eligibility cum Entrance Test, NTA), based on the NCERT Class 11 and 12 syllabus", "Indian Class 11 and 12 students applying to medical colleges"],
  cbse12: ["the CBSE Class 12 board examinations, NCERT syllabus", "Indian Class 12 students"],
  mdcat: ["the MDCAT (Medical and Dental College Admission Test, PMDC syllabus)", "Pakistani FSc / pre-medical students"],
  y12au: ["Australian Year 12 examinations (NSW HSC, Victorian VCE and Queensland QCE)", "Australian Year 11 and 12 students"],
  ncea: ["NCEA Level 3 and New Zealand Scholarship examinations", "New Zealand Year 13 students"],
  cape: ["CXC CAPE (Caribbean Advanced Proficiency Examination)", "sixth form students in the Caribbean"],
  csec: ["CXC CSEC (Caribbean Secondary Education Certificate)", "secondary school students in the Caribbean"],
  ib: ["the International Baccalaureate (IB) Diploma Programme examinations", "IB Diploma students in schools around the world"],
  cie: ["Cambridge International AS and A Level examinations", "students in Cambridge international schools around the world"],
  igcse: ["Cambridge IGCSE examinations", "students in Cambridge international schools around the world"],
};
export const PREP_MAX = 25; // questions per request: the browser splits a long mock into parts

const str = (v) => typeof v === "string" && v.trim().length > 0;
const SUBJECT = /^[A-Za-z][A-Za-z0-9 .,'&()-]{1,59}$/;

const INSTRUCTIONS = (o) => `You are an experienced teacher and examiner who prepares students for ${PREP_EXAMS[o.exam][0]}.
Your students are ${PREP_EXAMS[o.exam][1]}.
Write exactly ${o.count} multiple-choice PRACTICE questions for: ${o.subjects.join(", ")}.${o.subjects.length > 1 ? " Spread them evenly across these subjects, and set each question's subject to one of them exactly as written." : ""}
- Match the standard, style and current syllabus of this exam for each subject, with the spelling, units, currency and examples its students know. Where the real exam also has written or structured questions, write multiple-choice questions that test the same knowledge and skills. ${o.topic ? `Focus on these topics: ${o.topic}.` : o.part ? `This is part ${o.part[0]} of ${o.part[1]} of one long test, and the other parts are written separately: so there are no repeats, take the syllabus topics in their usual order and use only the topics in portion ${o.part[0]} of ${o.part[1]} equal portions of the syllabus.` : "Cover the whole syllabus: spread the questions over many topics, not just one."}
- These are new practice questions. Never say or suggest that a question comes from a real past paper, and never mention a year.
- Each question stands on its own (for English, keep any passage to a few sentences inside the question). One clearly correct answer, 4 options of similar length, believable wrong options (common mistakes), no "all of the above" or "none of the above". answer_index is 0-3: vary the position of the correct answer. Check every answer twice: a wrong answer key is the worst mistake.
- explanation: 1-3 short sentences that teach why the answer is right, in simple words a 16-year-old understands. For calculations, show the key working.
- When a question points to an underlined word or phrase (as in "the underlined word"), wrap it in <u> and </u>. Use no other HTML tags anywhere.
- topic: the syllabus topic, as a short name (like "Motion", "Quadratic equations", "Synonyms").
- No two questions may test the same point. Mix easy, medium and hard questions.
${MATH_RULES}
Write the questions and options in English (for a language subject, in the way that exam tests it).${LANGUAGES[o.language] ? ` Write each explanation in ${LANGUAGES[o.language]}, the way a friendly student explains to a classmate, keeping technical terms, formulas and numbers in English.` : ""}`;

const SCHEMA = {
  type: "object",
  required: ["questions"],
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object", required: ["subject", "question", "options", "answer_index", "explanation", "topic"],
        properties: {
          subject: { type: "string" }, question: { type: "string" }, options: { type: "array", items: { type: "string" } },
          answer_index: { type: "integer" }, explanation: { type: "string" }, topic: { type: "string" },
        },
      },
    },
  },
};

/** Clean practice questions; null when there are none. A question's subject must be one asked for. */
export function cleanPrep(d, subjects) {
  const list = Array.isArray(d?.questions) ? d.questions : [];
  const seen = new Set();
  const out = [];
  for (const q of list) {
    if (!q || !str(q.question) || !Array.isArray(q.options) || q.options.length !== 4 || !q.options.every(str)) continue;
    if (!Number.isInteger(q.answer_index) || q.answer_index < 0 || q.answer_index > 3) continue;
    const opts = q.options.map((x) => x.trim().slice(0, 400));
    if (new Set(opts.map((x) => x.toLowerCase())).size < 4) continue; // two options the same
    const text = q.question.trim().slice(0, 1500);
    if (seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    const subject = subjects.find((s) => s.toLowerCase() === String(q.subject || "").trim().toLowerCase()) || subjects[0];
    out.push({
      subject, question: text, options: opts, answer_index: q.answer_index,
      explanation: str(q.explanation) ? q.explanation.trim().slice(0, 800) : "", topic: str(q.topic) ? q.topic.trim().slice(0, 60) : "General",
    });
  }
  return out.length ? { questions: out } : null;
}

/** Demo mode (no AI): stand-in questions, so the screens can be tried. */
export function demoPrep(subjects, count, part = null) {
  return {
    demo: true,
    questions: Array.from({ length: count }, (_, k) => {
      const subject = subjects[k % subjects.length];
      const a = (k * 3 + 1) % 4;
      const options = ["A wrong option", "Another wrong option", "A third wrong option"];
      options.splice(a, 0, "The right option");
      return {
        subject, question: `Demo question ${k + 1}${part ? `, part ${part[0]}` : ""} (${subject}): with the AI on, a real practice question is written here. Pick "The right option".`,
        options, answer_index: a, explanation: "With the AI on, a short explanation of the answer is written here.", topic: `Demo topic ${(k % 3) + 1}`,
      };
    }),
  };
}

/** Checks a prep request. Returns { error } or the cleaned options. */
export function prepOptions(b) {
  if (!PREP_EXAMS[b.exam]) return { error: "Pick your exam first." };
  const subjects = Array.isArray(b.subjects) ? [...new Set(b.subjects.filter((s) => typeof s === "string").map((s) => s.trim()))] : [];
  if (!subjects.length || subjects.length > 4 || subjects.length !== b.subjects.length || !subjects.every((s) => SUBJECT.test(s))) return { error: "Pick 1 to 4 subjects." };
  if (!Number.isInteger(b.count) || b.count < 1 || b.count > PREP_MAX) return { error: `Ask for 1 to ${PREP_MAX} questions at a time.` };
  if (b.topic != null && (typeof b.topic !== "string" || b.topic.length > 300)) return { error: "The topic is too long." };
  if (b.language != null && b.language !== "english" && !LANGUAGES[b.language]) return { error: "Unknown language." };
  let part = null;
  if (b.part != null) {
    if (!Array.isArray(b.part) || b.part.length !== 2 || !b.part.every(Number.isInteger) || b.part[1] < 2 || b.part[1] > 10 || b.part[0] < 1 || b.part[0] > b.part[1]) return { error: "Invalid request." };
    part = b.part;
  }
  return { exam: b.exam, subjects, count: b.count, part, topic: (b.topic || "").trim().replace(/\s+/g, " "), language: b.language || "english" };
}

export async function prepPOST(request, body) {
  const o = prepOptions(body);
  if (o.error) return fail(o.error);
  if (isDemo()) return json(demoPrep(o.subjects, o.count, o.part));

  const quota = await guard(request, "chat");
  if (quota.error) return json(quota.error.body, quota.error.status);
  const busy = (why) => {
    console.error("prep: couldn't write questions:", why);
    return fail("The AI is busy right now, so the questions couldn't be written. Please try again in a minute. This wasn't counted.", 503);
  };
  const check = (d) => cleanPrep(d, o.subjects);
  const about = `Exam: ${PREP_EXAMS[o.exam][0]}\nSubjects: ${o.subjects.join(", ")}${o.topic ? `\nTopics asked for: ${o.topic}` : ""}`;
  const ask = `Write the ${o.count} practice questions.`;
  try {
    let out;
    if (provider() === "gemini") {
      out = await geminiStudySet(INSTRUCTIONS(o), SCHEMA, "Exam practice", about, check, ask, 120_000);
    } else {
      const response = await claude().beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: INSTRUCTIONS(o) }, { type: "text", text: about }],
        messages: [{ role: "user", content: ask }],
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      });
      if (response.stop_reason === "refusal") return fail("The AI declined to write these questions.", 422);
      const block = response.content.find((b) => b.type === "text");
      out = block ? check(JSON.parse(block.text)) : null;
      if (!out) return busy("unusable reply");
    }
    await quota.record();
    return json(out);
  } catch (error) {
    if (error instanceof GeminiError && error.status === 422) return fail("The AI declined to write these questions.", 422);
    return busy(error);
  }
}
