import type { Metadata } from "next";
import { Cormorant_Garamond, EB_Garamond } from "next/font/google";

import "./globals.css";
import { AuthProvider } from "./providers";
import { arabicFont } from "@/lib/fonts";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

const display = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});

// Echte Kursive mit klassischer Buchanmutung fuer Zitate.
const quote = EB_Garamond({
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  variable: "--font-quote",
});

export const metadata: Metadata = {
  title: { default: `${SITE_NAME} – ${SITE_TAGLINE}`, template: `%s – ${SITE_NAME}` },
  description: "Online-Unterricht für Quran-Rezitation und islamische Wissenschaften",
};

// Enthaelt nur noch das HTML-Grundgeruest. Das sichtbare Layout (Marketing-Nav
// vs. Sidebar-App-Shell) wird von den darunterliegenden Route-Groups
// (site)/layout.tsx und (app)/layout.tsx festgelegt.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" className={`${display.variable} ${quote.variable} ${arabicFont.variable}`}>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
