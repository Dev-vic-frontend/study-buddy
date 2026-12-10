// Daily study reminder through the student's own calendar app: the phone's calendar notifies
// them every day at the time they pick, with no account, keys or server needed.
// - Google Calendar: a link that opens a ready-made event repeating every day until the exam.
// - Other calendars (iPhone, Samsung, Outlook): an .ics file with one event per study day that
//   lists that day's tasks from the plan, plus the exam day.
import { addDays, dayKey, parseDay } from "./plan.js";

const pad = (n) => String(n).padStart(2, "0");
const compact = (k) => k.replace(/-/g, ""); // "2026-12-10" -> "20261210"
const at = (k, time) => `${compact(k)}T${time.replace(":", "")}00`; // local ("floating") time
const plus = (time, mins) => {
  const [h, m] = time.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};
export const goodTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t));

/** The first reminder day: today, or tomorrow when today's time has already passed. */
export function firstDay(time, now = new Date()) {
  const [h, m] = time.split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() < h * 60 + m ? dayKey(now) : addDays(dayKey(now), 1);
}

/** The last day to remind: the day before the exam, or 30 days when there's no plan. */
function lastDay(plan, start) {
  if (plan?.examDate && plan.examDate > start) return addDays(plan.examDate, -1);
  return addDays(start, 29);
}

/** A Google Calendar link for one event repeating daily at `time`. */
export function googleLink({ title, url, time, plan, now = new Date() }) {
  const start = firstDay(time, now);
  const end = lastDay(plan, start);
  const details = `Time to study "${title}".${plan ? " Open Study Buddy to see today's tasks in your plan." : " Review your flashcards and take the quiz."}\n${url}`;
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: `📚 Study time: ${title}`,
    dates: `${at(start, time)}/${at(start, plus(time, 30))}`,
    details,
    recur: `RRULE:FREQ=DAILY;UNTIL=${compact(end)}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

const escText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds a line to 75 bytes as the calendar format requires (without splitting a character). */
function fold(line) {
  const out = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** An .ics calendar file: one event per study day with that day's tasks, then the exam day. */
export function icsFile({ title, url, time, plan, now = new Date() }) {
  const start = firstDay(time, now);
  const end = lastDay(plan, start);
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const uid = (k) => `${compact(k)}-${Math.random().toString(36).slice(2, 10)}@study-buddy`;
  const event = (k, summary, description, from = time, mins = 30) => [
    "BEGIN:VEVENT", `UID:${uid(k)}`, `DTSTAMP:${stamp}`,
    `DTSTART:${at(k, from)}`, `DTEND:${at(k, plus(from, mins))}`,
    `SUMMARY:${escText(summary)}`, `DESCRIPTION:${escText(description)}`, `URL:${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escText(summary)}`, "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT",
  ];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Study Buddy//Study reminders//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  const byDay = new Map((plan?.days || []).map((d) => [d.date, d.tasks.filter((t) => !t.done)]));
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const tasks = byDay.get(k) || [];
    const left = plan?.examDate ? Math.round((parseDay(plan.examDate) - parseDay(k)) / 86400000) : null;
    const summary = tasks.length ? `📚 ${title}: ${tasks.length} task${tasks.length === 1 ? "" : "s"} today` : `📚 Study time: ${title}`;
    const description = [
      left != null ? `Your exam is in ${left} day${left === 1 ? "" : "s"}.` : "",
      tasks.length ? `Today:\n${tasks.map((t) => `- ${t.label}`).join("\n")}` : "Review your flashcards and take the quiz.",
      `Open Study Buddy: ${url}`,
    ].filter(Boolean).join("\n\n");
    lines.push(...event(k, summary, description));
  }
  if (plan?.examDate && plan.examDate >= start) {
    lines.push(...event(plan.examDate, `🎯 Exam today: ${title}`, `Good luck! You've prepared for this.\n\n${url}`, "07:00", 15));
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
