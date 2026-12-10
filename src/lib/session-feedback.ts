import { createHmac, timingSafeEqual } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { normalizeEmail, optedOutEmails } from "@/lib/email-optout";
import { groupRecipients } from "@/lib/enrollment-recipients";
import { recordEvent } from "@/lib/notifications";
import { deleteSampleAudio, READING_SAMPLE_RETENTION_DAYS } from "@/lib/reading-samples";

// Feedback der Teilnehmer zu einer Stunde (ClassSession). Nach der Stunde bekommt jeder
// Teilnehmer (bei Kindern der Konto-Inhaber) eine Mail mit einem persoenlichen Link, ueber den
// er ohne Konto zwei Sterne-Bewertungen und auf Wunsch Details abgibt. Jede Antwort wird sofort
// gespeichert. Kommunikation und Webseite gehoeren nicht zur einzelnen Stunde und sind bewusst
// nicht Teil dieses Bogens (spaeter ggf. eigener Fragebogen).

export type FeedbackQuestion = {
  key: string;
  // Kurzform fuer die Auswertung, z. B. "Tempo"
  short: string;
  label: string;
  // [Wert, Beschriftung]; der Wert wird gespeichert
  options: readonly (readonly [string, string])[];
};

export const CONTENT_QUESTIONS = [
  { key: "niveau", short: "Niveau", label: "Wie war das Niveau?", options: [["leicht", "zu leicht"], ["passend", "passend"], ["schwer", "zu schwer"]] },
  { key: "tempo", short: "Tempo", label: "Wie war das Tempo?", options: [["langsam", "zu langsam"], ["passend", "passend"], ["schnell", "zu schnell"]] },
  { key: "erklaerungen", short: "Erklärungen verständlich", label: "Waren die Erklärungen verständlich?", options: [["ja", "ja"], ["teilweise", "teilweise"], ["nein", "nein"]] },
  {
    key: "rezitieren",
    short: "Selbst rezitiert",
    label: "Konntest du selbst rezitieren und wurdest korrigiert?",
    options: [["genug", "genug"], ["zu_wenig", "zu wenig"], ["nicht_gewollt", "wollte ich heute nicht"]],
  },
  {
    key: "tafel",
    short: "Tafel/Einblendungen hilfreich",
    label: "Waren Tafel und eingeblendete Inhalte hilfreich?",
    options: [["ja", "ja"], ["teilweise", "teilweise"], ["nein", "nein"], ["keine", "gab es nicht"]],
  },
  { key: "stoff", short: "Stoffmenge", label: "Wie viel Stoff war es?", options: [["weniger", "lieber weniger"], ["passend", "passend"], ["mehr", "lieber mehr"]] },
] as const satisfies readonly FeedbackQuestion[];

export const TECH_QUESTIONS = [
  {
    key: "verbindung",
    short: "Verbindung stabil",
    label: "War die Verbindung zum Unterrichtsraum stabil?",
    options: [["ja", "ja"], ["aussetzer", "kleine Aussetzer"], ["probleme", "große Probleme"]],
  },
  {
    key: "ton",
    short: "Lehrkraft gut zu hören",
    label: "War die Lehrkraft gut zu hören?",
    options: [["gut", "gut"], ["manchmal", "manchmal schlecht"], ["schwer", "schwer verständlich"]],
  },
  { key: "internet", short: "Eigene Internetverbindung", label: "Wie war deine eigene Internetverbindung?", options: [["gut", "gut"], ["mittel", "mittel"], ["schwach", "schwach"]] },
  { key: "geraet", short: "Gerät", label: "Mit welchem Gerät warst du dabei?", options: [["handy", "Handy"], ["tablet", "Tablet"], ["computer", "Computer"]] },
] as const satisfies readonly FeedbackQuestion[];

// Bewertung einer Antwort fuer die Balken der Auswertung: gewuenscht (good), Abweichung (mid),
// Problem (bad), trifft nicht zu (none); beim Geraet nur Kategorien (cat0-2).
export type AnswerTone = "good" | "mid" | "bad" | "none" | "cat0" | "cat1" | "cat2";

const ANSWER_TONES: Record<string, Record<string, AnswerTone>> = {
  niveau: { leicht: "mid", passend: "good", schwer: "mid" },
  tempo: { langsam: "mid", passend: "good", schnell: "mid" },
  erklaerungen: { ja: "good", teilweise: "mid", nein: "bad" },
  rezitieren: { genug: "good", zu_wenig: "bad", nicht_gewollt: "none" },
  tafel: { ja: "good", teilweise: "mid", nein: "bad", keine: "none" },
  stoff: { weniger: "mid", passend: "good", mehr: "mid" },
  verbindung: { ja: "good", aussetzer: "mid", probleme: "bad" },
  ton: { gut: "good", manchmal: "mid", schwer: "bad" },
  internet: { gut: "good", mittel: "mid", schwach: "bad" },
  geraet: { handy: "cat0", tablet: "cat1", computer: "cat2" },
};

export function answerTone(questionKey: string, value: string): AnswerTone {
  return ANSWER_TONES[questionKey]?.[value] ?? "none";
}

// Freie Felder ohne Auswahl: allgemeine Nachricht an die Lehrkraft und Beschreibung technischer Probleme.
export const FREE_TOPICS = { general: "allgemein", tech: "technik" } as const;

export const FEEDBACK_QUESTIONS: readonly FeedbackQuestion[] = [...CONTENT_QUESTIONS, ...TECH_QUESTIONS];

// Erlaubte Themen fuer Kommentare und Aufnahmen
export const FEEDBACK_TOPICS = new Set<string>([...FEEDBACK_QUESTIONS.map((q) => q.key), ...Object.values(FREE_TOPICS)]);

export const TOPIC_LABELS: Record<string, string> = {
  ...Object.fromEntries(FEEDBACK_QUESTIONS.map((q) => [q.key, q.short])),
  [FREE_TOPICS.general]: "Nachricht an die Lehrkraft",
  [FREE_TOPICS.tech]: "Was ist technisch passiert?",
};

export const MAX_COMMENT_LENGTH = 2000;
export const MAX_RECORDINGS_PER_FEEDBACK = 3;
// Bitte um Feedback hoechstens einmal pro Woche und Teilnehmer
const REQUEST_INTERVAL_DAYS = 6;
// Benachrichtigung der Lehrkraft so lange nach der ersten Antwort
const NOTIFY_DELAY_MIN = 30;
// So lange nach dem Ende der Stunde laesst sich das Feedback abgeben oder aendern
export const FEEDBACK_OPEN_DAYS = 7;
// Bitte geht etwa 30 Minuten nach dem Ende der Stunde raus
const REQUEST_DELAY_MIN = 30;

export type FeedbackState = {
  contentRating: number | null;
  techRating: number | null;
  answers: Record<string, string>;
  comments: Record<string, string>;
};

// Bereinigt eingehende Antworten: nur bekannte Fragen und Antworten, Sterne 1-5, Text gekuerzt.
export function sanitizeFeedback(input: unknown): FeedbackState {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rating = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
  const answers: Record<string, string> = {};
  const rawAnswers = (raw.answers && typeof raw.answers === "object" ? raw.answers : {}) as Record<string, unknown>;
  for (const q of FEEDBACK_QUESTIONS) {
    const v = rawAnswers[q.key];
    if (typeof v === "string" && q.options.some(([value]) => value === v)) answers[q.key] = v;
  }
  const comments: Record<string, string> = {};
  const rawComments = (raw.comments && typeof raw.comments === "object" ? raw.comments : {}) as Record<string, unknown>;
  for (const topic of FEEDBACK_TOPICS) {
    const v = rawComments[topic];
    if (typeof v === "string" && v.trim()) comments[topic] = v.trim().slice(0, MAX_COMMENT_LENGTH);
  }
  return { contentRating: rating(raw.contentRating), techRating: rating(raw.techRating), answers, comments };
}

export function readFeedbackState(row: {
  contentRating: number | null;
  techRating: number | null;
  answers: unknown;
  comments: unknown;
}): FeedbackState {
  return sanitizeFeedback(row);
}

export function hasAnyAnswer(state: FeedbackState) {
  return (
    state.contentRating !== null ||
    state.techRating !== null ||
    Object.keys(state.answers).length > 0 ||
    Object.keys(state.comments).length > 0
  );
}

// --- Persoenlicher Link -------------------------------------------------------------------

export function feedbackPath(token: string) {
  return `/rueckmeldung/${token}`;
}

function secret() {
  const value = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET ist nicht gesetzt.");
  return value;
}

function signature(id: string) {
  return createHmac("sha256", secret()).update(`rueckmeldung:${id}`).digest("base64url").slice(0, 32);
}

// "<Feedback-ID>-<Signatur>": laesst sich jederzeit neu erzeugen, ohne ihn zu speichern.
export function feedbackToken(feedbackId: string) {
  return `${feedbackId}-${signature(feedbackId)}`;
}

function parseToken(token: string) {
  const cut = token.indexOf("-");
  const id = token.slice(0, cut);
  const sig = token.slice(cut + 1);
  if (cut < 1 || !sig || id.length > 40 || !/^[a-z0-9]+$/.test(id)) return null;
  const expected = Buffer.from(signature(id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

export function feedbackClosesAt(session: { startsAt: Date; durationMin: number }) {
  return new Date(session.startsAt.getTime() + (session.durationMin + FEEDBACK_OPEN_DAYS * 24 * 60) * 60_000);
}

// Feedback zum Link; null, wenn der Link ungueltig ist oder die Frist abgelaufen ist.
export async function findFeedbackByToken(token: string | null | undefined) {
  const id = token && token.length < 100 ? parseToken(token) : null;
  if (!id) return null;
  const feedback = await prisma.sessionFeedback.findUnique({
    where: { id },
    include: {
      participant: { select: { name: true, muslimName: true } },
      session: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          durationMin: true,
          cancelledAt: true,
          course: { select: { id: true, title: true, teacher: { select: { name: true, muslimName: true } } } },
        },
      },
      recordings: { orderBy: { createdAt: "asc" }, select: { id: true, topic: true, durationSec: true, createdAt: true } },
    },
  });
  if (!feedback || feedback.session.cancelledAt) return null;
  if (feedbackClosesAt(feedback.session) < new Date()) return null;
  return feedback;
}

// --- Versand der Bitte (Erinnerungs-Cron) -------------------------------------------------

// Stunden, deren Ende mindestens 30 Minuten zurueckliegt und fuer die noch keine Bitte
// verschickt wurde. Liegt das Ende schon laenger als 6 Stunden zurueck (z. B. Ausfall des
// Taktgebers oder erster Lauf nach dem Deploy), wird die Stunde ohne Versand abgehakt.
export async function findSessionsDueForFeedback(now = new Date()) {
  const candidates = await prisma.classSession.findMany({
    where: {
      feedbackRequestSentAt: null,
      cancelledAt: null,
      joinUrl: { not: null },
      startsAt: { gte: new Date(now.getTime() - 14 * 3600_000), lte: new Date(now.getTime() - REQUEST_DELAY_MIN * 60_000) },
    },
    select: { id: true, startsAt: true, durationMin: true },
  });
  const due: string[] = [];
  const stale: string[] = [];
  for (const s of candidates) {
    const end = s.startsAt.getTime() + s.durationMin * 60_000;
    if (end + REQUEST_DELAY_MIN * 60_000 > now.getTime()) continue;
    if (end < now.getTime() - 6 * 3600_000) stale.push(s.id);
    else due.push(s.id);
  }
  if (stale.length > 0) {
    await prisma.classSession.updateMany({ where: { id: { in: stale } }, data: { feedbackRequestSentAt: now } });
  }
  return due;
}

// Legt fuer eine Stunde die Feedback-Zeilen an und gibt zurueck, wer eine Bitte bekommt:
// eingeschriebene Teilnehmer, die nicht als abwesend oder entschuldigt eingetragen sind und in
// den letzten Tagen noch keine Bitte bekommen haben.
export async function prepareFeedbackRequests(sessionId: string, now = new Date()) {
  const classSession = await prisma.classSession.findUnique({
    where: { id: sessionId },
    include: {
      evaluations: { select: { participantId: true, attendance: true } },
      course: {
        include: {
          teacher: { select: { name: true, muslimName: true } },
          enrollments: {
            include: {
              user: { select: { name: true, muslimName: true, email: true } },
              participant: { select: { id: true, name: true, muslimName: true, email: true } },
            },
          },
        },
      },
    },
  });
  if (!classSession) return null;

  const absent = new Set(
    classSession.evaluations.filter((e) => e.attendance === "ABSENT" || e.attendance === "EXCUSED").map((e) => e.participantId),
  );
  // Wer die Bitte um Feedback abbestellt hat, bekommt keine (und keine offene Feedback-Zeile).
  const recipientEmail = (e: (typeof classSession.course.enrollments)[number]) => normalizeEmail(groupRecipients([e])[0].email);
  const optedOut = await optedOutEmails(classSession.course.enrollments.map(recipientEmail), "session_feedback");
  const candidates = classSession.course.enrollments.filter(
    (e) => !absent.has(e.participantId) && !optedOut.has(recipientEmail(e)),
  );
  const recent = await prisma.sessionFeedback.findMany({
    where: {
      participantId: { in: candidates.map((e) => e.participantId) },
      requestedAt: { gt: new Date(now.getTime() - REQUEST_INTERVAL_DAYS * 24 * 3600_000) },
    },
    select: { participantId: true },
  });
  const askedRecently = new Set(recent.map((r) => r.participantId));

  const requests: { enrollment: (typeof candidates)[number]; feedbackId: string }[] = [];
  for (const enrollment of candidates) {
    if (askedRecently.has(enrollment.participantId)) continue;
    const feedback = await prisma.sessionFeedback.upsert({
      where: { sessionId_participantId: { sessionId, participantId: enrollment.participantId } },
      create: { sessionId, participantId: enrollment.participantId, requestedAt: now },
      update: {},
      select: { id: true },
    });
    requests.push({ enrollment, feedbackId: feedback.id });
  }
  return { classSession, requests };
}

// --- Benachrichtigung der Lehrkraft --------------------------------------------------------

// Neues Feedback gesammelt melden (Erinnerungs-Cron): pro Stunde ein Ereignis "Neues Feedback"
// an Lehrkraft und Admins, sobald die erste Antwort mindestens 30 Minuten zurueckliegt (dann
// ist das Formular meist fertig ausgefuellt). Ohne Namen der Teilnehmer. Aeltere Antworten
// (z. B. vor Einfuehrung der Benachrichtigung) werden nicht nachgemeldet.
export async function notifyNewFeedback(now = new Date()) {
  const pending = await prisma.sessionFeedback.findMany({
    where: {
      notifiedAt: null,
      answeredAt: {
        lte: new Date(now.getTime() - NOTIFY_DELAY_MIN * 60_000),
        gte: new Date(now.getTime() - 3 * 24 * 3600_000),
      },
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      contentRating: true,
      techRating: true,
      session: { select: { id: true, title: true, startsAt: true, courseId: true, course: { select: { title: true } } } },
    },
  });
  const bySession = new Map<string, typeof pending>();
  for (const f of pending) bySession.set(f.session.id, [...(bySession.get(f.session.id) ?? []), f]);

  for (const group of bySession.values()) {
    const { session } = group[0];
    await recordEvent({
      type: "SESSION_FEEDBACK_RECEIVED",
      dedupeKey: `session-feedback:${session.id}:${group[0].id}`,
      courseId: session.courseId,
      data: {
        course: session.course.title,
        sessionId: session.id,
        sessionTitle: session.title,
        sessionStartsAt: session.startsAt.toISOString(),
        count: group.length,
        contentAvg: averageRating(group.map((f) => f.contentRating)),
        techAvg: averageRating(group.map((f) => f.techRating)),
      },
    });
    await prisma.sessionFeedback.updateMany({ where: { id: { in: group.map((f) => f.id) } }, data: { notifiedAt: now } });
  }
  return bySession.size;
}

// Neues, von der Lehrkraft noch nicht angesehenes Feedback eines oder mehrerer Kurse
// (Hinweis in Kursliste und Kursverwaltung), je Stunde mit Zahl der Antworten.
export async function unseenFeedback(courseIds: string[]) {
  if (courseIds.length === 0) return [];
  const rows = await prisma.sessionFeedback.groupBy({
    by: ["sessionId"],
    where: { seenAt: null, answeredAt: { not: null }, session: { courseId: { in: courseIds } } },
    _count: { _all: true },
  });
  if (rows.length === 0) return [];
  const sessions = await prisma.classSession.findMany({
    where: { id: { in: rows.map((r) => r.sessionId) } },
    select: { id: true, title: true, startsAt: true, courseId: true },
    orderBy: { startsAt: "desc" },
  });
  const counts = new Map(rows.map((r) => [r.sessionId, r._count._all]));
  return sessions.map((s) => ({ ...s, count: counts.get(s.id) ?? 0 }));
}

// Die Lehrkraft des Kurses hat das Feedback einer Stunde angesehen.
export async function markFeedbackSeen(sessionId: string) {
  await prisma.sessionFeedback.updateMany({
    where: { sessionId, seenAt: null, answeredAt: { not: null } },
    data: { seenAt: new Date() },
  });
}

// --- Aufbewahrung -------------------------------------------------------------------------

// Sprachnachrichten nach Ablauf der Aufbewahrungsfrist loeschen (wie Leseproben, 6 Monate).
export async function deleteExpiredFeedbackRecordings() {
  const cutoff = new Date(Date.now() - READING_SAMPLE_RETENTION_DAYS * 24 * 3600 * 1000);
  const expired = await prisma.sessionFeedbackRecording.findMany({
    where: { createdAt: { lt: cutoff } },
    select: { id: true, blobPathname: true },
    take: 200,
  });
  for (const recording of expired) await deleteSampleAudio(recording);
  if (expired.length > 0) {
    await prisma.sessionFeedbackRecording.deleteMany({ where: { id: { in: expired.map((r) => r.id) } } });
  }
  return expired.length;
}

// --- Auswertung fuer Lehrkraft und Admin --------------------------------------------------

export function averageRating(values: (number | null)[]) {
  const given = values.filter((v): v is number => v !== null);
  if (given.length === 0) return null;
  return given.reduce((a, b) => a + b, 0) / given.length;
}

export function formatRating(value: number | null) {
  return value === null ? "–" : value.toLocaleString("de-DE", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
}

export function answerLabel(questionKey: string, value: string) {
  return FEEDBACK_QUESTIONS.find((q) => q.key === questionKey)?.options.find(([v]) => v === value)?.[1] ?? value;
}
