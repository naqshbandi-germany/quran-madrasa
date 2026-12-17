import { safeUrl } from "@/lib/course-content-access";

// Texte des Kursaufbaus (Textseite, Textfeld, Beschreibungen) werden als Dokument des
// WYSIWYG-Editors (Tiptap, Entscheidung E3) im JSON-Format gespeichert. Beim Speichern und beim
// Anzeigen gilt eine Positivliste: nur die Elemente der kleinen Werkzeugleiste, Links nur mit
// http(s). Alles andere (eingefuegtes HTML, Skripte, fremde Formate) wird verworfen. Angezeigt
// wird das Dokument ueber React-Elemente (src/components/rich-text.tsx), nie als rohes HTML.

export type RichMark = { type: "bold" | "italic" } | { type: "link"; attrs: { href: string } };

export type RichNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: RichMark[];
  text?: string;
};

const BLOCKS = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote"]);
const LEAVES = new Set(["hardBreak", "horizontalRule"]);
const MAX_LENGTH = 200_000;

function cleanMarks(marks: unknown): RichMark[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const out: RichMark[] = [];
  for (const m of marks) {
    if (!m || typeof m !== "object") continue;
    const type = (m as { type?: unknown }).type;
    if (type === "bold" || type === "italic") out.push({ type });
    if (type === "link") {
      const href = safeUrl(String((m as { attrs?: { href?: unknown } }).attrs?.href ?? ""));
      if (href) out.push({ type: "link", attrs: { href } });
    }
  }
  return out.length ? out : undefined;
}

// Schreibrichtung pro Absatz: "rtl" fuer Arabisch (Knopf in der Werkzeugleiste), sonst automatisch.
function cleanDir(attrs: unknown) {
  const dir = (attrs as { dir?: unknown } | undefined)?.dir;
  return dir === "rtl" ? { dir: "rtl" } : undefined;
}

function cleanNode(node: unknown): RichNode | null {
  if (!node || typeof node !== "object") return null;
  const n = node as RichNode;
  if (n.type === "text") {
    if (typeof n.text !== "string" || n.text === "") return null;
    const marks = cleanMarks(n.marks);
    return marks ? { type: "text", text: n.text, marks } : { type: "text", text: n.text };
  }
  if (LEAVES.has(n.type)) return { type: n.type };
  if (!BLOCKS.has(n.type)) return null;
  const content = Array.isArray(n.content) ? n.content.map(cleanNode).filter((c): c is RichNode => c !== null) : [];
  const out: RichNode = { type: n.type };
  if (content.length) out.content = content;
  if (n.type === "heading") {
    const level = Number(n.attrs?.level);
    out.attrs = { level: level === 3 ? 3 : 2, ...cleanDir(n.attrs) };
  } else if (n.type === "paragraph") {
    const dir = cleanDir(n.attrs);
    if (dir) out.attrs = dir;
  } else if (n.type === "orderedList") {
    const start = Number(n.attrs?.start);
    if (Number.isInteger(start) && start > 1 && start < 10_000) out.attrs = { start };
  }
  return out;
}

// Bereinigtes Dokument oder null (leer bzw. ungueltig).
export function sanitizeRichText(value: unknown): RichNode | null {
  let parsed: unknown = value;
  if (typeof value === "string") {
    if (value.trim() === "" || value.length > MAX_LENGTH) return null;
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object" || (parsed as RichNode).type !== "doc") return null;
  const content = ((parsed as RichNode).content ?? []).map(cleanNode).filter((c): c is RichNode => c !== null);
  const doc: RichNode = { type: "doc", content };
  return isEmptyRichText(doc) ? null : doc;
}

function hasText(node: RichNode): boolean {
  if (node.type === "text") return Boolean(node.text?.trim());
  if (node.type === "horizontalRule") return true;
  return (node.content ?? []).some(hasText);
}

export function isEmptyRichText(doc: RichNode | null) {
  return !doc || !hasText(doc);
}

// Gespeicherter Wert fuer die Datenbank (bereinigt) oder null.
export function richTextForStorage(value: unknown) {
  const doc = sanitizeRichText(value);
  return doc ? JSON.stringify(doc) : null;
}

// Reiner Text, z. B. fuer Vorschauen in Listen.
export function richTextToPlain(value: unknown, max = 160) {
  const doc = sanitizeRichText(value);
  if (!doc) return "";
  const parts: string[] = [];
  const walk = (n: RichNode) => {
    if (n.type === "text" && n.text) parts.push(n.text);
    (n.content ?? []).forEach(walk);
    if (BLOCKS.has(n.type)) parts.push(" ");
  };
  walk(doc);
  const text = parts.join("").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
