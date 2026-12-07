import Link from "next/link";

import { OrnamentDivider } from "@/components/ornament";

export const metadata = { title: "Danke für deine Förderung" };

export default function SupportThanksPage() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-4xl font-semibold text-azure-800">JazakAllahu khayran!</h1>
        <OrnamentDivider className="mt-3" />
      </section>
      <div className="max-w-3xl space-y-3 text-brand-900">
        <p>
          Danke für deine Fördermitgliedschaft. Dein Beitrag hilft, dass Kinder und Erwachsene aus Familien mit wenig
          Geld am Unterricht teilnehmen können.
        </p>
        <p>
          In wenigen Minuten bekommst du eine E-Mail mit einem persönlichen Link. Darüber kannst du deine Förderung
          jederzeit ansehen, die Zahlungsart ändern oder sie beenden. Bitte bewahre die Mail auf.
        </p>
        <p>
          <Link href="/" className="font-medium text-azure-800 underline">
            Zur Startseite
          </Link>
        </p>
      </div>
    </div>
  );
}
