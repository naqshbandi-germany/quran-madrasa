"use client";

import { useActionState, useState } from "react";

import { FormAlert } from "@/components/form/form-alert";
import { ActionButton } from "@/components/submit-button";
import { requestManageLink } from "@/lib/support-actions";

const INPUT = "w-full border border-brand-300 bg-white px-3 py-2 text-brand-900";

function euro(cents: number) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(cents / 100);
}

// Foerdermitgliedschaft abschliessen: feste Stufe oder eigener Betrag, dann weiter zu Stripe.
export function SupportForm({ tiers, minCents, maxCents }: { tiers: readonly number[]; minCents: number; maxCents: number }) {
  const [choice, setChoice] = useState<number | "custom">(tiers[1] ?? tiers[0]);
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const customCents = Math.round(Number(custom.replace(",", ".")) * 100);
  const amountCents = choice === "custom" ? customCents : choice;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!Number.isFinite(amountCents) || amountCents < minCents || amountCents > maxCents) {
      setError(`Bitte wähle einen Betrag zwischen ${euro(minCents)} und ${euro(maxCents)} im Monat.`);
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/foerdern", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents, name, email }),
      });
      const data = await response.json().catch(() => ({}));
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(data.error ?? "Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    } catch {
      setError("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
    }
    setLoading(false);
  }

  return (
    <form onSubmit={submit} className="space-y-5 border border-gold-400/40 bg-white p-5">
      <fieldset>
        <legend className="font-semibold text-azure-800">Dein Beitrag im Monat</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {tiers.map((cents) => (
            <label
              key={cents}
              className={`cursor-pointer border px-4 py-2 font-medium transition focus-within:outline focus-within:outline-2 focus-within:outline-azure-700 ${
                choice === cents ? "border-brass bg-brass text-white" : "border-brand-300 bg-white text-brand-900 hover:bg-brand-50"
              }`}
            >
              <input
                type="radio"
                name="tier"
                checked={choice === cents}
                onChange={() => setChoice(cents)}
                className="sr-only"
              />
              {euro(cents)}
            </label>
          ))}
          <label
            className={`cursor-pointer border px-4 py-2 font-medium transition focus-within:outline focus-within:outline-2 focus-within:outline-azure-700 ${
              choice === "custom" ? "border-brass bg-brass text-white" : "border-brand-300 bg-white text-brand-900 hover:bg-brand-50"
            }`}
          >
            <input
              type="radio"
              name="tier"
              checked={choice === "custom"}
              onChange={() => setChoice("custom")}
              className="sr-only"
            />
            Eigener Betrag
          </label>
        </div>
        {choice === "custom" && (
          <label className="mt-3 block max-w-xs text-sm text-brand-900">
            Betrag in Euro pro Monat (ab {euro(minCents)})
            <input
              type="text"
              inputMode="decimal"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="z. B. 15"
              className={`mt-1 ${INPUT}`}
              autoFocus
            />
          </label>
        )}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-brand-900">
          Dein Name (für die Anrede)
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`mt-1 ${INPUT}`}
          />
        </label>
        <label className="block text-sm text-brand-900">
          E-Mail-Adresse
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`mt-1 ${INPUT}`}
          />
        </label>
      </div>

      <FormAlert>{error}</FormAlert>

      <p className="text-sm text-brand-900/75">
        Die Zahlung läuft monatlich und sicher über Stripe. Du kannst die Förderung jederzeit beenden. Den Link dazu
        bekommst du nach dem Abschluss per E-Mail.
      </p>
      <ActionButton type="submit" pending={loading} pendingLabel="Einen Moment …" className="btn-primary btn-display h-12 px-6">
        {Number.isFinite(amountCents) && amountCents >= minCents
          ? `Mit ${euro(amountCents)} im Monat fördern`
          : "Fördermitglied werden"}
      </ActionButton>
    </form>
  );
}

// Verwalten-Link neu anfordern (z. B. wenn die Mail verloren ging).
export function ResendLinkForm() {
  const [state, action, pending] = useActionState(requestManageLink, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-sm text-brand-900">
          E-Mail-Adresse deiner Förderung
          <input type="email" name="email" required autoComplete="email" className={`mt-1 ${INPUT} sm:w-72`} />
        </label>
        <ActionButton
          type="submit"
          pending={pending}
          pendingLabel="Wird gesendet …"
          className="border border-brand-300 bg-white px-4 py-2 text-sm font-medium text-brand-900 hover:bg-brand-50"
        >
          Link schicken
        </ActionButton>
      </div>
      {state && (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-brand-900" : "text-red-700"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
