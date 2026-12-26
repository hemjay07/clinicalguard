// The ClinicalGuard mark (round 5, C1b): the C of ClinicalGuard as an open ring, and the proofreader's caret,
// in red, caught in its gap. The answer has a gap; ClinicalGuard marks it. With `animate`, the ring draws
// itself leaving the gap, then the caret slides in (index.css, .cg-mark-anim); reduced motion shows it whole.
import { recall, remember } from "../storage";

export const MARK_RING = "M41.0 19.5 A18 18 0 1 0 41.0 44.5";
export const MARK_CARET = "M56 21.5 L44 32 L56 42.5";

export function Mark({ size = 22, className = "", caret = "var(--cg-missed)", animate = false }: {
  size?: number; className?: string; caret?: string; animate?: boolean;
}) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={`${className}${animate ? " cg-mark-anim" : ""}`}>
      <path className="cg-mark-ring" pathLength={1} d={MARK_RING} fill="none" stroke="currentColor" strokeWidth={9.5} strokeLinecap="round" />
      <path className="cg-mark-caret" d={MARK_CARET} fill="none" stroke={caret} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The draw-in plays once per visit, on the first landing view. Computed once, so the margin and the phone
// top bar (only one of which is visible) agree.
let drawn: boolean | null = null;
export function drawMarkOnce(pathname: string): boolean {
  if (drawn === null) {
    drawn = pathname === "/" && !recall("session", "cg_mark_drawn");
    if (drawn) remember("session", "cg_mark_drawn", "1");
  }
  return drawn;
}
