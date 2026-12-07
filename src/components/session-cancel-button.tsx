"use client";

import { useActionState, useRef } from "react";

import { EmailPreview } from "@/components/email-preview";
import { BanIcon } from "@/components/icons";
import { ROW_ACTION_DANGER } from "@/components/row-action";
import type { EditableEmail } from "@/lib/email-templates";
import { cancelClassSessionWithMail, type CancelSessionState } from "@/lib/teacher-actions";
import { ActionButton, FormFeedback } from "@/components/submit-button";

// Stunde absagen (auch kurzfristig oder waehrend sie laeuft): Fenster mit der Absage-Mail
// (Vorschau, Text fuer diesen Versand anpassbar, z. B. mit dem Grund) und Bestaetigung.
export function SessionCancelButton({
  sessionId,
  running,
  editable,
  values,
  recipientCount,
  recipientLabel,
}: {
  sessionId: string;
  // Stunde hat schon begonnen
  running: boolean;
  editable: EditableEmail;
  // Angaben fuer die Vorschau: name (erster Empfaenger), kurs, stunde, datum, link
  values: Record<string, string>;
  // Anzahl der Mails (Teilnehmer mit derselben Adresse bekommen eine gemeinsame)
  recipientCount: number;
  recipientLabel?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<CancelSessionState, FormData>(cancelClassSessionWithMail, null);

  return (
    <>
      <button type="button" onClick={() => dialogRef.current?.showModal()} className={ROW_ACTION_DANGER}>
        <BanIcon />
        Absagen
      </button>
      <dialog
        ref={dialogRef}
        className="w-[min(40rem,calc(100vw-2rem))] whitespace-normal border border-gold-400/60 bg-white p-0 text-left backdrop:bg-black/40"
      >
        <form action={action} className="space-y-4 p-5">
          <input type="hidden" name="sessionId" value={sessionId} />
          <h2 className="text-lg font-semibold text-azure-800">
            {running ? "Laufende Stunde absagen" : "Stunde absagen"}
          </h2>
          <p className="text-sm text-brand-700">
            {recipientCount === 0
              ? "Im Kurs ist niemand eingeschrieben, es wird keine E-Mail verschickt."
              : `${recipientCount} ${recipientCount === 1 ? "Empfänger bekommt" : "Empfänger bekommen"} diese Absage sofort per E-Mail.`}{" "}
            Das Zoom-Meeting wird gelöscht, Erinnerungen entfallen.
          </p>
          {recipientCount > 0 && (
            <p className="text-sm text-brand-700">
              Unter „Text anpassen“ kannst du einen Grund ergänzen, z. B. „wegen eines Stromausfalls“.
            </p>
          )}
          {recipientCount > 0 && (
            <EmailPreview
              templateKey="session_cancelled"
              editable={editable}
              values={values}
              recipientLabel={recipientLabel}
              defaultOpen
            />
          )}
          <div className="flex flex-wrap gap-3">
            <ActionButton
              pending={pending}
              pendingLabel="Wird abgesagt …"
              className="bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
            >
              Stunde absagen
            </ActionButton>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="border border-brand-300 px-4 py-2 text-sm text-brand-900 hover:bg-brand-50"
            >
              Abbrechen
            </button>
          </div>
          <FormFeedback state={state} pending={pending} />
        </form>
      </dialog>
    </>
  );
}
