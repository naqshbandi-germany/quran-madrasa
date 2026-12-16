// In GitHub Codespaces laeuft die App hinter der Weiterleitung von GitHub
// (<codespace>-3000.app.github.dev). Nur dort werden diese Adressen fuer den Dev-Server und fuer
// Server Actions zugelassen; auf Vercel und lokal ist die Liste leer und nichts aendert sich.
const codespaceHosts =
  process.env.CODESPACES === "true"
    ? [`*.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev"}`]
    : [];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: codespaceHosts,
  experimental: {
    // Datei-Upload in die Mediathek (Server Action); Vercel-Funktionen nehmen ohnehin
    // hoechstens ca. 4,5 MB pro Anfrage an, siehe src/lib/media.ts.
    serverActions: { bodySizeLimit: "5mb", allowedOrigins: codespaceHosts },
  },
};

export default nextConfig;
