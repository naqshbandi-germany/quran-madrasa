"use client";

import { useActionState, useState } from "react";

import { fieldClass } from "@/components/date-time-fields";
import { TrialSlotFields } from "@/components/trial-slot-fields";
import { createEmptyTrial, type CreateTrialState } from "@/lib/trial-actions";
import { SubmitButton } from "@/components/submit-button";

const INITIAL: CreateTrialState = {};

// Probestunde anlegen (Termine > Termin anlegen): Kurs, Termin und Dauer. Gaeste sind optional:
// "Anlegen" legt sie leer an, "Anlegen und Schüler einladen" fuehrt danach zur Einladung mit der
// neuen Probestunde vorausgewaehlt.
export function TrialCreateForm({
  courses,
  timeZoneHint,
}: {
  courses: { id: string; title: string }[];
  timeZoneHint?: string;
}) {
  const [state, action, pending] = useActionState(createEmptyTrial, INITIAL);
  const [courseId, setCourseId] = useState(courses.length === 1 ? courses[0].id : "");
  const [startsAt, setStartsAt] = useState("");
  const [duration, setDuration] = useState("30");
  const errors = state.errors ?? {};

  return (
    <form action={action} className="grid gap-4 text-sm sm:grid-cols-2">
      {errors.form && (
        <p role="alert" className="col-span-full border border-red-300 bg-red-50 px-4 py-3 text-red-900">
          {errors.form}
        </p>
      )}
      <label className="col-span-full flex flex-col text-brand-700">
        Kurs
        <select
          name="courseId"
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className={fieldClass(Boolean(errors.courseId))}
        >
          <option value="" disabled>
            Kurs wählen
          </option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        {errors.courseId && <span className="mt-1 text-sm text-red-700">{errors.courseId}</span>}
      </label>
      <div className="col-span-full">
        <TrialSlotFields
          idPrefix="probestunde-neu"
          startsAtName="startsAt"
          durationName="durationMin"
          startsAt={startsAt}
          onStartsAtChange={setStartsAt}
          duration={duration}
          onDurationChange={setDuration}
          timeZoneHint={timeZoneHint}
          error={errors.startsAt}
        />
      </div>
      <div className="col-span-full flex flex-wrap items-start gap-3">
        <SubmitButton
          name="next"
          value="einladen"
          pending={pending}
          pendingLabel="Wird angelegt …"
          className="btn-primary px-4 py-2"
        >
          Anlegen und Schüler einladen
        </SubmitButton>
        <button
          name="next"
          value="fertig"
          disabled={pending}
          className="border border-brand-300 bg-white px-4 py-2 font-medium text-brand-900 hover:bg-brand-50 disabled:opacity-60"
        >
          Nur anlegen
        </button>
      </div>
    </form>
  );
}
