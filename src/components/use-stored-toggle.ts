"use client";

import { useEffect, useState } from "react";

// Ein-/Ausgeklappt-Zustand, der im Browser gespeichert bleibt (auch nach Seitenwechsel/Neuladen).
export function useStoredToggle(key: string, initial = false) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const stored = window.localStorage.getItem(key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Wert erst nach dem Hydrieren lesen
    if (stored !== null) setValue(stored === "1");
  }, [key]);
  const toggle = () =>
    setValue((v) => {
      window.localStorage.setItem(key, v ? "0" : "1");
      return !v;
    });
  return [value, toggle] as const;
}
