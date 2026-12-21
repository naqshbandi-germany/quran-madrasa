"use client";

import { signOutHere } from "@/lib/sign-out";

export function AppSignOutButton() {
  return (
    <button onClick={() => signOutHere("/")} className="text-brand-700 underline">
      Abmelden
    </button>
  );
}
