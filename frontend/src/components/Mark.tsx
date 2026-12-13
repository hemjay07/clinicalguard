// The ClinicalGuard mark, N1 "nine verdicts" (design/REBUILD.md): case 708's nine checklist lines in
// reading order. Eight were found in gpt-4o's answer (filled, in the text colour); the eighth,
// tuberculosis, was not (an open red ring). The site uses the same pair: filled = met, open red ring = missed.
export function Mark({ size = 22, className = "", ring = "var(--cg-missed)" }: { size?: number; className?: string; ring?: string }) {
  const dots = [];
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 3; k++) {
      const cx = 15 + k * 17, cy = 15 + r * 17;
      dots.push(r === 2 && k === 1
        ? <circle key={`${r}${k}`} cx={cx} cy={cy} r={5} fill="none" stroke={ring} strokeWidth={4} />
        : <circle key={`${r}${k}`} cx={cx} cy={cy} r={6.5} fill="currentColor" />);
    }
  }
  return <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className={className}>{dots}</svg>;
}
