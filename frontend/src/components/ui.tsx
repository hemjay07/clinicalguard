// Shared UI primitives, built on the design system (see index.css).

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export function PageContainer({ children }: { children: ReactNode }) {
  // Beside the desktop margin, pages share the landing's inset (64 px) and align to the margin.
  return <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:mx-0 lg:max-w-[1120px] lg:px-16 lg:py-14">{children}</div>;
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  // The free-tier backend cold-starts in 30-60s after idle. If loading drags
  // past a few seconds, say so — a silent spinner reads as "broken".
  const [slow, setSlow] = useState(false);
  // Drives the wake-up progress bar: flips one frame after `slow` so the CSS
  // width transition animates from its 3% starting point.
  const [fill, setFill] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!slow) return;
    const id = requestAnimationFrame(() => setFill(true));
    return () => cancelAnimationFrame(id);
  }, [slow]);
  return (
    <div className="text-sm text-neutral-500">
      <div className="flex items-center gap-2.5">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-neutral-200 border-t-brand-600" />
        <span>{label}</span>
      </div>
      {slow && (
        <>
          <p className="mt-2 text-xs text-neutral-500">
            The server is waking up from sleep. This first load can take up to a minute, subsequent pages will be fast.
          </p>
          {/* A bounded-feeling wait: eases toward 95% over ~50s (the typical
              cold start) and holds there until the real data lands. */}
          <span className="mt-2.5 block h-1 w-full max-w-xs overflow-hidden rounded-full bg-neutral-200">
            <span
              className="block h-full rounded-full bg-brand-600"
              style={{ width: fill ? "95%" : "3%", transition: "width 50s cubic-bezier(0.2, 0.6, 0.3, 1)" }}
            />
          </span>
        </>
      )}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {message}
    </div>
  );
}

export function SectionCard({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="cg-card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="cg-eyebrow">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// Numbered pages for a long list. Shows every page up to 9; beyond that the first, the last and the
// neighbours of the current one, with gaps marked.
export function Pager({ page, pages, onPage, label = "Pages" }: { page: number; pages: number; onPage: (p: number) => void; label?: string }) {
  if (pages <= 1) return null;
  const nums = pages <= 9 ? Array.from({ length: pages }, (_, i) => i + 1)
    : [...new Set([1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  const btn = "flex h-11 min-w-11 items-center justify-center rounded px-3 text-sm font-medium transition-colors";
  return (
    <nav aria-label={label} className="mt-6 flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1} className={`${btn} text-brand-700 hover:bg-neutral-200 disabled:text-neutral-400`}>← Previous</button>
      {nums.map((n, i) => (
        <span key={n} className="flex items-center gap-1.5">
          {i > 0 && n - nums[i - 1] > 1 && <span className="px-1 text-neutral-500" aria-hidden="true">…</span>}
          <button type="button" onClick={() => onPage(n)} aria-current={n === page ? "page" : undefined}
            className={`${btn} ${n === page ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-200"}`}>{n}</button>
        </span>
      ))}
      <button type="button" onClick={() => onPage(page + 1)} disabled={page === pages} className={`${btn} text-brand-700 hover:bg-neutral-200 disabled:text-neutral-400`}>Next →</button>
      <span className="ml-2 text-sm text-neutral-500">Page {page} of {pages}</span>
    </nav>
  );
}

// Shown instead of the sign-in form when the doctor is signed in but the ClinicalGuard server did not
// answer who they are (AuthContext retried for about half a minute first).
export function ServerDown({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="cg-paper-card mx-auto w-full max-w-md lg:mt-4" role="alert">
      <h1 className="font-serif text-[26px] font-medium leading-tight text-neutral-900">You're signed in, but the ClinicalGuard server didn't answer.</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-neutral-700">
        It may still be waking up, or your connection may not be reaching it. Try again in a moment. If it keeps
        happening, switch between Wi-Fi and mobile data.
      </p>
      <button type="button" onClick={onRetry} className="cg-btn-primary mt-5 px-5 py-2.5">Try again</button>
    </div>
  );
}

