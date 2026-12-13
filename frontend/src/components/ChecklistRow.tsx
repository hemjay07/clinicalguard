// The checklist row: the one drawing the site uses for a case's items. The doctor writes it while
// authoring; the evidence pages mark it. Signs (design/REBUILD.md): a filled dot is met, an open red ring
// is missed, the same pair as the mark. Written lines carry an empty grey circle.
import type { CSSProperties } from "react";

export type RowState = "written" | "met" | "missed";

const SR: Record<RowState, string> = { written: "", met: "Met.", missed: "Not met." };

export function ChecklistRow({ text, state = "written", note, style }: {
  text: string; state?: RowState; note?: string; style?: CSSProperties;
}) {
  return (
    <li className={`cg-row cg-row-${state}`} style={style}>
      <span className="cg-row-mark" aria-hidden="true" />
      <span className="cg-row-text">
        {SR[state] && <span className="sr-only">{SR[state]} </span>}{text}
        {note && <span className="cg-row-note">{note}</span>}
      </span>
    </li>
  );
}
