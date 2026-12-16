import { uiFont } from "@/lib/fonts";

// Benutzerbereich (Dashboard, Konto): bleibt in den Farben der Website, wirkt aber wie eine
// Oberflaeche: serifenlose Schrift auch fuer Ueberschriften und Knoepfe. Stile in globals.css
// unter .user-area.
export function UserArea({ children }: { children: React.ReactNode }) {
  return <div className={`${uiFont.variable} user-area`}>{children}</div>;
}
