// The flow's navigation contract. Screen ids are stable because drafts,
// feedback notes and analytics key on them, while the numbers an author sees
// are derived from position — so these two things have to be tested against
// each other, or a reordering silently breaks resume links for in-progress
// cases.

import { describe, it, expect } from "vitest";
import {
  FLOW_STEPS,
  PHASES,
  SCREENS,
  displayNumber,
  emptyOptional,
  enrichmentTarget,
  foldTarget,
  isValidFlowParam,
  phaseSteps,
  screenById,
  screenFilled,
  screenSummary,
  stepIndexForScreen,
} from "./flow";
import { EMPTY } from "./caseForm";
import type { FormState } from "./caseForm";
import { ARCHETYPES } from "./guidance";

const form = (patch: Partial<FormState> = {}): FormState => ({ ...EMPTY, ...patch });

describe("displayed step numbers", () => {
  it("reads 1 2 3 / 1 2 3 4 5 6 + 7 / 1 2 with no gaps", () => {
    // v1 (Dec 2026): "About this case" folds under the scenario, so phase 1
    // has no "+" step. Phase 2 walks the four core screens, "When it depends",
    // when to call for help, the "+" step, then provenance.
    const shown = PHASES.map((p) => phaseSteps(p.n).map(displayNumber).join(" "));
    expect(shown).toEqual(["1 2 3", "1 2 3 4 5 6 + 7", "1 2"]);
  });

  it("numbers by position even though the underlying ids are out of order", () => {
    // Provenance kept id 1.5 when it moved into phase 2; it now comes after the
    // optional extras and must show 7 (the "+" takes no number).
    const steps = phaseSteps(2);
    const provenance = steps.find((s) => s.kind === "screen" && s.screen.kind === "provenance")!;
    expect(provenance.id).toBe("1.5");
    expect(displayNumber(provenance)).toBe("7");
    expect(steps.indexOf(provenance)).toBe(steps.length - 1);
    expect(steps[steps.length - 2].kind).toBe("enrichment");
  });
});

describe("resuming a case", () => {
  it("resolves every screen id, so an old draft link still opens", () => {
    for (const s of SCREENS) {
      expect(isValidFlowParam(s.id), `screen ${s.id}`).toBe(true);
      expect(stepIndexForScreen(s.id)).toBeGreaterThanOrEqual(0);
    }
  });

  it("sends an optional question to the grouped step, with its group opened", () => {
    const target = enrichmentTarget("2.10"); // complications
    expect(target?.key).toBe("complications");
    expect(FLOW_STEPS[stepIndexForScreen("2.10")].kind).toBe("enrichment");
  });

  it("sends situational items to the 'When it depends' step, right after Treatments", () => {
    for (const id of ["2.6", "2.9"]) {
      const step = FLOW_STEPS[stepIndexForScreen(id)];
      expect(step.kind, id).toBe("bundle");
      expect(step.id).toBe("2.w");
    }
    const i = FLOW_STEPS.findIndex((s) => s.id === "2.w");
    expect(FLOW_STEPS[i - 1].id).toBe("2.7");
  });

  it("gives the ask its own step after the scenario, and calling for help one after 'When it depends'", () => {
    const ids = FLOW_STEPS.map((s) => s.id);
    expect(ids[ids.indexOf("1.2") + 1]).toBe("1.4");
    expect(ids[ids.indexOf("2.w") + 1]).toBe("2.12");
    expect(screenById("1.4")?.optional).toBeFalsy();
    expect(screenById("2.12")?.optional).toBeFalsy();
  });

  it("opens 'About this case' folded under the scenario (ADR-035, [2654])", () => {
    expect(foldTarget("1.3")?.key).toBe("about");
    expect(FLOW_STEPS[stepIndexForScreen("1.3")].id).toBe("1.2");
  });

  it("resumes a draft saved on the retired phase-1 optional step at the scenario", () => {
    expect(isValidFlowParam("1.more")).toBe(true);
    expect(FLOW_STEPS[stepIndexForScreen("1.more")].id).toBe("1.2");
  });

  it("resolves a retired Expected screen id to its core screen", () => {
    // 2.5 / 2.8 were folded into 2.4 / 2.7 (ADR-035); old drafts must still land.
    expect(FLOW_STEPS[stepIndexForScreen("2.5")].id).toBe("2.4");
    expect(FLOW_STEPS[stepIndexForScreen("2.8")].id).toBe("2.7");
  });

  it("falls back to the first step for an unknown id rather than throwing", () => {
    expect(stepIndexForScreen("9.9")).toBe(0);
    expect(isValidFlowParam("9.9")).toBe(false);
  });

  it("keeps every screen reachable from some step", () => {
    for (const s of SCREENS) expect(screenById(s.id)).toBeTruthy();
  });
});

describe("what counts as answered", () => {
  it("counts provenance answered only when the submit gate would let it through", () => {
    // Filled must mean the same thing submit means, or a dot reads "done" on a
    // case submit will bounce.
    expect(screenFilled("provenance", form())).toBe(false);
    // A tier that needs no notes is answered on the tier alone.
    expect(screenFilled("provenance", form({ guideline_provenance: "nstg_only" }))).toBe(true);
    // A tier that claims an outside source is not answered until the notes exist.
    expect(screenFilled("provenance", form({ guideline_provenance: "nstg_plus_other" }))).toBe(false);
    expect(
      screenFilled("provenance", form({ guideline_provenance: "nstg_plus_other", provenance_notes: "WHO guidance." }))
    ).toBe(true);
  });

  it("counts a declared-empty safety answer as answered", () => {
    expect(screenFilled("safety_harm", form({ safety_none_declared: true }))).toBe(true);
    expect(screenFilled("safety_harm", form())).toBe(false);
  });

  it("counts monitoring when either tier has content", () => {
    expect(screenFilled("monitoring", form({ mon_expected: "Temperature" }))).toBe(true);
  });
});

describe("review summaries", () => {
  it("shows the plain sentence for a reasoning pattern, never the framework's name", () => {
    const value = ARCHETYPES[0].value;
    const summary = screenSummary("archetypes", form({ archetypes: [value] }));
    expect(summary).toBe(ARCHETYPES[0].plain);
    expect(summary).not.toContain(ARCHETYPES[0].label);
  });

  it("pairs the provenance tier with its notes", () => {
    const s = screenSummary(
      "provenance",
      form({ guideline_provenance: "nstg_plus_other", provenance_notes: "WHO TB-HIV guidance." })
    );
    expect(s).toContain("Mostly NSTG");
    expect(s).toContain("WHO TB-HIV guidance.");
  });
});

describe("optional sections", () => {
  it("counts only unanswered optional screens", () => {
    // "Nothing to add" on "When it depends" means considered, not missing.
    const declared = emptyOptional(form({ situational_none_declared: true })).map((s) => s.id);
    expect(declared).not.toContain("2.6");
    expect(declared).not.toContain("2.12");
    const before = emptyOptional(form()).length;
    const after = emptyOptional(form({ complications: "Cerebral malaria" })).length;
    expect(after).toBe(before - 1);
  });

  it("never counts a required screen as an optional one", () => {
    expect(emptyOptional(form()).every((s) => s.optional)).toBe(true);
  });
});
