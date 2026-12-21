import { signOut } from "next-auth/react";

// Abmelden und auf derselben Adresse bleiben. signOut({ callbackUrl }) leitet ueber die in
// NEXTAUTH_URL eingetragene Adresse weiter; in Vorschauen ist das die Live-Seite. Deshalb ohne
// Weiterleitung abmelden und den Pfad selbst im aktuellen Host oeffnen (voller Reload, damit die
// Sitzung ueberall verschwindet). Nur in Client-Komponenten verwenden.
export async function signOutHere(path = "/") {
  await signOut({ redirect: false });
  window.location.href = path.startsWith("/") ? path : "/";
}
