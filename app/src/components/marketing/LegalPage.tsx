/**
 * Title and text only — the shared body of /terms and /privacy. Rendered
 * inside the bare (marketing) layout, so no tab bar, no wallet connect, no
 * app shell; the page background is the same navy the homepage uses (it
 * comes from the root layout, nothing is set here).
 */
export function LegalPage({ title, paragraphs }: { title: string; paragraphs: readonly string[] }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16 md:py-24 space-y-6">
      <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">{title}</h1>
      {paragraphs.map((text) => (
        <p key={text} className="text-sm md:text-base leading-relaxed">
          {text}
        </p>
      ))}
    </main>
  );
}
