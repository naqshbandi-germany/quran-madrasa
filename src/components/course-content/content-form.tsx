"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";

import { ActionForm } from "@/components/action-form";
import type { ActionResult } from "@/lib/account-actions";
import { MAX_BLOB_FILE_BYTES, MAX_FILE_BYTES, formatBytes, mimeTypeFor, safeFileName } from "@/lib/media";

// Formular des Kursaufbaus: wie ActionForm (Fehler an den Feldern), nach Erfolg optional
// weiter zu einer Seite (z. B. zurueck zur Kursseite nach dem Anlegen eines Inhalts).
// Mit Blob-Speicher (blob) gehen neu gewaehlte Dateien (Feld "uploads") vorher direkt vom
// Browser in den Speicher, wie in der Mediathek; der Server bekommt nur die Pfade
// ("blobUploads") und prueft sie. Ohne Blob-Speicher laufen sie mit dem Formular (bis 4 MB).
export function ContentForm({
  action,
  successHref,
  className,
  blob,
  children,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  successHref?: string;
  className?: string;
  blob?: { access: "public" | "private"; userId: string } | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <ActionForm
      className={className}
      action={async (formData) => {
        const files = formData.getAll("uploads").filter((v): v is File => v instanceof File && v.size > 0);
        const max = blob ? MAX_BLOB_FILE_BYTES : MAX_FILE_BYTES;
        const tooBig = files.find((f) => f.size > max);
        if (tooBig) {
          const error = `„${tooBig.name}“ ist zu groß (${formatBytes(tooBig.size)}, höchstens ${formatBytes(max)}).`;
          return { ok: false, message: error, errors: { files: error } };
        }
        if (blob && files.length > 0) {
          try {
            const uploaded = [];
            for (const file of files) {
              const fileName = safeFileName(file.name);
              const contentType = mimeTypeFor(fileName);
              if (!contentType) return { ok: false, message: `„${fileName}“: Dieser Dateityp ist nicht erlaubt.` };
              const result = await upload(`media/${blob.userId}/${fileName}`, file, {
                access: blob.access,
                contentType,
                handleUploadUrl: "/api/media/upload",
                multipart: file.size > 100 * 1024 * 1024,
              });
              uploaded.push({ pathname: result.pathname, fileName });
            }
            formData.delete("uploads");
            formData.set("blobUploads", JSON.stringify(uploaded));
          } catch (err) {
            console.error("Upload fehlgeschlagen:", err);
            return { ok: false, message: "Der Upload hat nicht geklappt. Bitte versuche es noch einmal." };
          }
        }
        const result = await action({ ok: false }, formData);
        if (result.ok && successHref) router.push(successHref);
        return result;
      }}
    >
      {children}
    </ActionForm>
  );
}
