import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/site";

// Paj legal yo (konfidansyalite, kondisyon): tèks la ekri dirèkteman nan 2 lang yo (ht, fr)
export type LegalSection = { title: string; body: (string | string[])[] };
export type LegalDoc = { title: string; intro: string; updated: string; sections: LegalSection[]; other: { href: string; label: string } };

export function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 text-zinc-300">
      <h1 className="text-3xl font-extrabold tracking-tight text-white">{doc.title}</h1>
      <p className="mt-2 text-sm text-zinc-500">{doc.updated}</p>
      <p className="mt-6 leading-relaxed">{doc.intro}</p>
      {doc.sections.map((s, i) => (
        <section key={s.title} className="mt-8">
          <h2 className="text-lg font-bold text-white">
            {i + 1}. {s.title}
          </h2>
          {s.body.map((b, j) =>
            Array.isArray(b) ? (
              <ul key={j} className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed">
                {b.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            ) : (
              <p key={j} className="mt-3 leading-relaxed">
                {b}
              </p>
            ),
          )}
        </section>
      ))}
      <p className="mt-10 border-t border-zinc-800 pt-6 text-sm">
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-citron-300 hover:underline">
          {CONTACT_EMAIL}
        </a>
        {" · "}
        <Link href={doc.other.href} className="hover:text-white hover:underline">
          {doc.other.label}
        </Link>
      </p>
    </article>
  );
}
