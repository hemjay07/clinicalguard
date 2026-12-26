// What the header says about the author's work, and whether that claim is
// true.
//
// Why this exists (26 Dec 2026): a failed PUT used to set the state to "auto",
// which the header showed as "Saved" — so a doctor writing with no signal was
// told their case was on the server when it was only in this browser. And an
// edit to a submitted case said "No unsaved changes" while unsubmitted edits
// sat in the form. Both labels now have their own state.

export type SaveKind =
  | "none" // nothing typed yet, or typed a moment ago and on its way
  | "auto" // on the server
  | "local" // typed, but the server has not taken it
  | "unsaved" // neither the server nor this browser has it
  | "edits" // unsubmitted edits to an already-submitted case
  | "submitted";

export interface SaveLabels {
  // The short word beside the dot.
  short: string;
  // The longer line (tooltip on desktop, title attribute).
  long: string;
  // True when the author should see it on a phone too: their work is not where
  // they think it is.
  warn: boolean;
}

export function saveLabels(kind: SaveKind, savedAt: string | null, isEdit: boolean, fmtTime: (iso: string) => string): SaveLabels {
  switch (kind) {
    case "auto":
      return {
        short: "Saved",
        long: savedAt ? `Auto-saved at ${fmtTime(savedAt)}` : "Saved",
        warn: false,
      };
    case "local":
      return {
        short: "On this device only",
        long: "Not on your account yet. A copy is on this device.",
        warn: true,
      };
    case "unsaved":
      return {
        short: "Not saved",
        long: "No copy could be kept on this device. Keep this page open.",
        warn: true,
      };
    case "edits":
      return {
        short: "Changes not submitted",
        long: "Your changes are kept on this device. Press Submit to save them to the case.",
        warn: true,
      };
    case "submitted":
      return {
        short: isEdit ? "Saved" : "Submitted",
        long: savedAt
          ? `${isEdit ? "Saved" : "Submitted"} at ${fmtTime(savedAt)}`
          : isEdit ? "Saved" : "Submitted",
        warn: false,
      };
    default:
      return {
        short: isEdit ? "Saved" : "Not saved",
        long: isEdit ? "No unsaved changes" : "Not yet saved",
        warn: false,
      };
  }
}
