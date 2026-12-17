"use client";

import { EditorContent, Extension, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";

// WYSIWYG-Editor fuer den Kursaufbau (Entscheidung E3): Man sieht beim Schreiben, wie der Text
// aussieht. Die Werkzeugleiste ist bewusst klein: fett, kursiv, zwei Ueberschriften, Listen,
// Zitat, Link und ein Knopf fuer arabische Absaetze (von rechts nach links, groessere Schrift).
// Beim Einfuegen aus Word oder Webseiten bleibt nur, was der Editor kennt; der Server bereinigt
// das Dokument beim Speichern noch einmal (src/lib/rich-text.ts). Der Wert geht als JSON in
// einem versteckten Feld mit.

// Schreibrichtung pro Absatz/Ueberschrift: dir="rtl" fuer Arabisch.
const TextDirection = Extension.create({
  name: "textDirection",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => (element.getAttribute("dir") === "rtl" ? "rtl" : null),
            renderHTML: (attributes) =>
              attributes.dir === "rtl" ? { dir: "rtl", lang: "ar", class: "font-arabic text-2xl leading-loose" } : { dir: "auto" },
          },
        },
      },
    ];
  },
});

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    code: false,
    codeBlock: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      protocols: ["http", "https"],
      isAllowedUri: (url) => /^https?:\/\//i.test(url),
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    },
  }),
  TextDirection,
];

function parseInitial(value: string | null | undefined) {
  if (!value) return "";
  try {
    return JSON.parse(value);
  } catch {
    return "";
  }
}

const BTN =
  "min-h-9 min-w-9 border border-transparent px-2 text-sm text-azure-800 hover:border-brand-300 disabled:opacity-40 aria-pressed:border-azure-800 aria-pressed:bg-azure-800 aria-pressed:text-white";

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      rtl: e.isActive("paragraph", { dir: "rtl" }) || e.isActive("heading", { dir: "rtl" }),
    }),
  });

  function setLink() {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Adresse des Links (https://…). Leer lassen, um den Link zu entfernen.", previous ?? "https://");
    if (url === null) return;
    if (url.trim() === "" || url.trim() === "https://") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }

  function toggleArabic() {
    const dir = state.rtl ? null : "rtl";
    editor.chain().focus().updateAttributes("paragraph", { dir }).updateAttributes("heading", { dir }).run();
  }

  const button = (label: string, pressed: boolean, onClick: () => void, title: string) => (
    <button type="button" className={BTN} aria-pressed={pressed} title={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div role="toolbar" aria-label="Formatierung" className="flex flex-wrap gap-1 border-b border-brand-200 bg-brand-50 p-1">
      {button("F", state.bold, () => editor.chain().focus().toggleBold().run(), "Fett")}
      {button("K", state.italic, () => editor.chain().focus().toggleItalic().run(), "Kursiv")}
      {button("Ü1", state.h2, () => editor.chain().focus().toggleHeading({ level: 2 }).run(), "Überschrift")}
      {button("Ü2", state.h3, () => editor.chain().focus().toggleHeading({ level: 3 }).run(), "Zwischenüberschrift")}
      {button("• Liste", state.bullet, () => editor.chain().focus().toggleBulletList().run(), "Aufzählung")}
      {button("1. Liste", state.ordered, () => editor.chain().focus().toggleOrderedList().run(), "Nummerierte Liste")}
      {button("„Zitat“", state.quote, () => editor.chain().focus().toggleBlockquote().run(), "Zitat")}
      {button("Link", state.link, setLink, "Link einfügen oder ändern")}
      {button("عربي Arabisch", state.rtl, toggleArabic, "Absatz auf Arabisch (von rechts nach links)")}
    </div>
  );
}

export function RichTextEditor({
  name,
  defaultValue,
  label,
  id,
  minHeight = "12rem",
}: {
  name: string;
  defaultValue?: string | null;
  label: string;
  id: string;
  minHeight?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const editor = useEditor({
    extensions,
    content: parseInitial(defaultValue),
    // Kein Rendern auf dem Server (sonst Abweichung beim Hydrieren)
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id,
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        class: "rich-text-editor space-y-3 px-3 py-2 outline-none",
        style: `min-height:${minHeight}`,
      },
    },
    onUpdate: ({ editor: e }) => setValue(e.isEmpty ? "" : JSON.stringify(e.getJSON())),
  });

  return (
    <div className="mt-1 border border-brand-300 bg-white focus-within:border-azure-700">
      {editor ? <Toolbar editor={editor} /> : <div className="h-11 border-b border-brand-200 bg-brand-50" />}
      <EditorContent editor={editor} />
      {!editor && <div style={{ minHeight }} />}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
