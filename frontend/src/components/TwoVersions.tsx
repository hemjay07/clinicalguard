// Shown instead of the form while there are two versions of the same work.
// Nothing is saved, sent or thrown away until the doctor picks.

import { PageContainer, ErrorBox } from "./ui";

export function TwoVersions({ sentence, first, second, onFirst, onSecond, busy, failed }: {
  sentence: string;
  first: string;
  second: string;
  onFirst: () => void;
  onSecond: () => void;
  busy?: boolean;
  // The server's reason, or true when it gave none.
  failed?: boolean | string;
}) {
  return (
    <PageContainer>
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900" role="alert">
        <p className="text-[15px] font-medium">{sentence}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button onClick={onFirst} disabled={busy} className="cg-btn-primary px-4 py-2 text-sm disabled:opacity-50">{first}</button>
          <button onClick={onSecond} disabled={busy} className="cg-btn-secondary px-4 py-2 text-sm disabled:opacity-50">{second}</button>
        </div>
      </div>
      {failed && <div className="mt-3"><ErrorBox message={typeof failed === "string" ? failed : "That did not go through. Check your connection and try again."} /></div>}
    </PageContainer>
  );
}
