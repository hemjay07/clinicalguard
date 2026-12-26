// Shown wherever text from our copy of the guideline is shown.
export function GapsNotice({ className }: { className: string }) {
  return (
    <p className={`rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-relaxed text-amber-900 ${className}`}>
      Do not use a dose from this page. This copy has gaps, and some doses look misprinted.
    </p>
  );
}

// In place of text the server holds back (clinicalguard/api/taken_down.py).
export function TakenDown({ pages, misprint }: { pages?: string | null; misprint?: boolean }) {
  // No page numbers and no link: the book's own page is what is in doubt.
  if (misprint) {
    return (
      <p className="text-sm leading-relaxed text-neutral-800">
        Treatment not shown: a dose here may be misprinted. Use another source.
      </p>
    );
  }
  return (
    <p className="text-sm leading-relaxed text-neutral-800">
      Not shown here. Read it in the guideline, {pages}.{" "}
      <a href="https://health.gov.ng/hospital-services-policy/" target="_blank" rel="noreferrer" className="text-brand-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-brand-700">
        Find it on the Ministry of Health site
      </a>
    </p>
  );
}
