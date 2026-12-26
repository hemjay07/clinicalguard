import { describe, it, expect } from "vitest";
import { saveLabels } from "./saveState";

const at = () => "09:00";

// Regression (26 Dec 2026): a save that failed was shown as "Saved", and an
// edit to a submitted case said "No unsaved changes" while edits were sitting
// unsubmitted in the form. Both told a tired doctor their work was somewhere
// it was not.
describe("saveLabels", () => {
  it("does not call work saved when it is only on this device", () => {
    const l = saveLabels("local", null, false, at);
    expect(l.short).not.toMatch(/^Saved/);
    expect(l.short.toLowerCase()).toContain("device");
    expect(l.warn).toBe(true);
  });

  it("does not claim there are no unsaved changes while edits are unsubmitted", () => {
    const l = saveLabels("edits", null, true, at);
    expect(l.long).not.toContain("No unsaved changes");
    expect(l.short).toBe("Changes not submitted");
    expect(l.warn).toBe(true);
  });

  it("still says saved when the server has it", () => {
    const l = saveLabels("auto", "2026-12-26T09:00:00Z", false, at);
    expect(l.short).toBe("Saved");
    expect(l.long).toBe("Auto-saved at 09:00");
    expect(l.warn).toBe(false);
  });

  it("keeps the old wording for an untouched form and a submitted case", () => {
    expect(saveLabels("none", null, false, at).short).toBe("Not saved");
    expect(saveLabels("none", null, true, at).long).toBe("No unsaved changes");
    expect(saveLabels("submitted", "2026-12-26T09:00:00Z", false, at).long).toBe("Submitted at 09:00");
    expect(saveLabels("submitted", null, true, at).short).toBe("Saved");
  });
});
