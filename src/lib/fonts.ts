import { Amiri, Inter } from "next/font/google";

// Serifenlose Oberflaechen-Schrift: Verwaltungsbereich (Lehrer/Admin) und Benutzerbereich
// (Dashboard, Konto). Die Website selbst nutzt Cormorant Garamond fuer Ueberschriften.
export const uiFont = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-app" });

// Arabische Schrift fuer Absaetze von rechts nach links im Kursaufbau (Knopf "Arabisch" im Editor).
// Ohne Vorladen: Die Datei wird nur geladen, wenn auf der Seite arabischer Text steht.
export const arabicFont = Amiri({ subsets: ["arabic"], weight: ["400", "700"], variable: "--font-arabic", preload: false });
