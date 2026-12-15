import { Inter } from "next/font/google";

// Serifenlose Oberflaechen-Schrift: Verwaltungsbereich (Lehrer/Admin) und Benutzerbereich
// (Dashboard, Konto). Die Website selbst nutzt Cormorant Garamond fuer Ueberschriften.
export const uiFont = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-app" });
