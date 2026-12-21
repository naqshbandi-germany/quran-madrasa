"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";

import { FormAlert } from "@/components/form/form-alert";
import { PasswordField } from "@/components/form/password-field";
import { passwordMeetsRules } from "@/lib/password-rules";
import { ActionButton } from "@/components/submit-button";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  // Einladung einer neuen Lehrkraft: erstes Passwort statt "neues" Passwort.
  const isInvite = searchParams.get("einladung") === "1";
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [password2Error, setPassword2Error] = useState<string | null>(null);
  const [formError, setFormError] = useState<React.ReactNode>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!passwordMeetsRules(password)) {
      setPasswordError("Das Passwort erfüllt noch nicht alle Anforderungen.");
      document.getElementById("reset-password")?.focus();
      return;
    }
    setPasswordError(null);
    if (password2 !== password) {
      setPassword2Error("Die beiden Passwörter stimmen nicht überein.");
      document.getElementById("reset-password2")?.focus();
      return;
    }
    setPassword2Error(null);

    setLoading(true);
    try {
      const response = await fetch("/api/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setFormError(
          <>
            {data.error ?? "Das hat nicht geklappt."}{" "}
            <Link href="/auth/passwort-vergessen" className="font-medium underline">
              Neuen Link anfordern
            </Link>
          </>,
        );
        return;
      }
      setDone(true);
    } catch {
      setFormError("Das hat nicht geklappt. Bitte versuche es in einem Moment noch einmal.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <h1 className="text-4xl font-semibold text-azure-800">Link ungültig</h1>
        <p className="text-brand-900/80">
          Dieser Link ist unvollständig.{" "}
          <Link href="/auth/passwort-vergessen" className="font-medium text-azure-800 underline">
            Neuen Link anfordern
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-4xl font-semibold text-azure-800">
        {isInvite ? "Willkommen! Lege dein Passwort fest" : "Neues Passwort festlegen"}
      </h1>
      {isInvite && !done && (
        <p className="mt-3 text-brand-900/80">
          Für dich wurde ein Lehrer-Zugang angelegt. Wähle ein Passwort, mit dem du dich künftig
          zusammen mit deiner E-Mail-Adresse anmeldest.
        </p>
      )}

      {done ? (
        <div role="status" className="mt-6 space-y-3 border border-gold-400/40 bg-white p-5">
          <p className="font-medium text-brand-900">
            {isInvite ? "Dein Passwort ist gespeichert. Dein Zugang ist jetzt aktiv." : "Dein Passwort wurde geändert."}
          </p>
          <Link
            href="/auth/signin"
            className="btn-primary btn-display inline-block px-5 py-2.5"
          >
            Jetzt anmelden
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <FormAlert>{formError}</FormAlert>
          <PasswordField
            id="reset-password"
            label={isInvite ? "Dein Passwort" : "Neues Passwort"}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            showRules
            error={passwordError}
          />
          <PasswordField
            id="reset-password2"
            name="password2"
            label="Passwort wiederholen"
            value={password2}
            onChange={(value) => {
              setPassword2(value);
              setPassword2Error(null);
            }}
            autoComplete="new-password"
            error={password2Error}
          />
          <ActionButton
            pending={loading}
            pendingLabel="Wird gespeichert …"
            className="btn-primary btn-display h-12 w-full px-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure-700"
          >
            Passwort speichern
          </ActionButton>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
