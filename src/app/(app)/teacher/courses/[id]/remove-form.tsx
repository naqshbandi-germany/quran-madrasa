import { ConfirmButton } from "@/components/confirm-button";
import { TrashIcon } from "@/components/icons";
import { ROW_ACTION_DANGER } from "@/components/row-action";

// Entfernen-Aktion mit Papierkorb-Symbol und Text, fragt vor dem Loeschen nach.
export function RemoveForm({
  action,
  fields,
  message,
  label = "Entfernen",
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  message: string;
  label?: string;
}) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <ConfirmButton
        message={message}
        className={ROW_ACTION_DANGER}
      >
        <TrashIcon />
        {label}
      </ConfirmButton>
    </form>
  );
}
