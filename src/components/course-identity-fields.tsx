"use client";

import { useState } from "react";

import { ALL_AGES, AGE_GROUPS, audienceLabel, retitle, STAGE_LABELS, STAGES } from "@/lib/course-stage";

// Titel, Stufe (Einstufung, Level 1-3) und Zielgruppe eines Kurses. Aendert man Stufe oder
// Zielgruppe, passt sich der Titel an (z. B. "Quran Level 2 – Erwachsene"); er bleibt aber frei
// bearbeitbar, ein Zusatz wie "(Testgruppe 2)" bleibt beim Anpassen erhalten.
export function CourseIdentityFields({
  defaultTitle = "",
  defaultStage = "",
  defaultAudience = ALL_AGES,
  titleError,
  inputClass,
  labelClass = "text-sm font-medium text-brand-700",
}: {
  defaultTitle?: string;
  defaultStage?: string;
  defaultAudience?: string;
  titleError?: string;
  inputClass: string;
  labelClass?: string;
}) {
  const [title, setTitle] = useState(defaultTitle);
  const [stage, setStage] = useState(defaultStage);
  const [audience, setAudience] = useState(defaultAudience || ALL_AGES);

  // Feste Auswahl plus eine bisherige Kombination (z. B. Kinder und Jugendliche), falls vorhanden.
  const audienceOptions = [...AGE_GROUPS, ALL_AGES];
  if (!audienceOptions.includes(audience as (typeof audienceOptions)[number])) audienceOptions.push(audience as never);

  function change(next: { stage: string; audience: string }) {
    setTitle((current) => retitle(current, { stage, audience }, next));
    setStage(next.stage);
    setAudience(next.audience);
  }

  return (
    <>
      <label className={`${labelClass} sm:col-span-2`}>
        Name des Kurses
        <input
          name="title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={titleError ? true : undefined}
          className={`${inputClass} text-base`}
        />
        <span className="mt-1 block text-xs font-normal text-brand-600">
          Wird aus Stufe und Zielgruppe vorgeschlagen und lässt sich frei ändern, z. B. „(Testgruppe 2)“ anhängen.
        </span>
        {titleError && <span className="mt-1 block text-sm text-red-700">{titleError}</span>}
      </label>
      <label className={labelClass}>
        Stufe (bei Quran-Kursen)
        <select
          name="quranStage"
          value={stage}
          onChange={(e) => change({ stage: e.target.value, audience })}
          className={inputClass}
        >
          <option value="">Keine Stufe (anderer Kurs)</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {s === "ASSESSMENT" ? "Einstufung (für die Probestunde)" : STAGE_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Zielgruppe
        <select
          name="audience"
          value={audience}
          onChange={(e) => change({ stage, audience: e.target.value })}
          className={inputClass}
        >
          {audienceOptions.map((key) => (
            <option key={key} value={key}>
              {audienceLabel(key)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
