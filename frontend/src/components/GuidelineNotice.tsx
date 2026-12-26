// Shown wherever text from our copy of the guideline is shown.
export function GapsNotice({ className }: { className: string }) {
  return (
    <p className={`rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-relaxed text-amber-900 ${className}`}>
      This copy has known gaps. Check the printed guideline before you use a dose.
    </p>
  );
}

// In place of a treatment the server holds back (clinicalguard/api/taken_down.py).
export function TreatmentTakenDown() {
  return (
    <p className="text-sm leading-relaxed text-neutral-800">
      The treatment on this page was wrong, so it has been taken down while a doctor checks it.
    </p>
  );
}
