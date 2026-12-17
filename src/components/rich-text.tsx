import { Fragment } from "react";

import { sanitizeRichText, type RichMark, type RichNode } from "@/lib/rich-text";

// Zeigt ein Dokument des Editors an (siehe src/lib/rich-text.ts). Es wird vorher noch einmal
// bereinigt und nur ueber React-Elemente ausgegeben, daher kann kein HTML eingeschleust werden.
// dir="auto" laesst arabische Absaetze von rechts nach links laufen, deutsche von links nach rechts.

function withMarks(text: string, marks: RichMark[] | undefined, key: number) {
  let out: React.ReactNode = text;
  for (const mark of marks ?? []) {
    if (mark.type === "bold") out = <strong>{out}</strong>;
    else if (mark.type === "italic") out = <em>{out}</em>;
    else if (mark.type === "link")
      out = (
        <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer nofollow" className="text-azure-700 underline underline-offset-2">
          {out}
        </a>
      );
  }
  return <Fragment key={key}>{out}</Fragment>;
}

function children(node: RichNode) {
  return (node.content ?? []).map((child, i) => renderNode(child, i));
}

function renderNode(node: RichNode, key: number): React.ReactNode {
  const rtl = node.attrs?.dir === "rtl";
  const dir = rtl ? "rtl" : "auto";
  const arabic = rtl ? "font-arabic text-2xl leading-loose" : "";
  switch (node.type) {
    case "text":
      return withMarks(node.text ?? "", node.marks, key);
    case "paragraph":
      return (
        <p key={key} dir={dir} className={arabic} lang={rtl ? "ar" : undefined}>
          {node.content ? children(node) : <br />}
        </p>
      );
    case "heading":
      return node.attrs?.level === 3 ? (
        <h4 key={key} dir={dir} className={`text-lg font-semibold text-azure-800 ${arabic}`}>
          {children(node)}
        </h4>
      ) : (
        <h3 key={key} dir={dir} className={`text-xl font-semibold text-azure-800 ${arabic}`}>
          {children(node)}
        </h3>
      );
    case "bulletList":
      return (
        <ul key={key} className="list-disc ps-6">
          {children(node)}
        </ul>
      );
    case "orderedList":
      return (
        <ol key={key} className="list-decimal ps-6" start={typeof node.attrs?.start === "number" ? node.attrs.start : undefined}>
          {children(node)}
        </ol>
      );
    case "listItem":
      return <li key={key}>{children(node)}</li>;
    case "blockquote":
      return (
        <blockquote key={key} className="border-s-4 border-gold-400 ps-4 text-brand-700">
          {children(node)}
        </blockquote>
      );
    case "hardBreak":
      return <br key={key} />;
    case "horizontalRule":
      return <hr key={key} className="border-gold-400/50" />;
    default:
      return null;
  }
}

export function RichText({ value, className = "" }: { value: string | null | undefined; className?: string }) {
  const doc = sanitizeRichText(value);
  if (!doc) return null;
  return <div className={`space-y-3 text-brand-900 ${className}`}>{children(doc)}</div>;
}
