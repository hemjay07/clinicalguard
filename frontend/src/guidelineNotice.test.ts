import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const GAPS = "Do not use a dose from this page. This copy has gaps, and some doses look misprinted.";
const PAGES = "pages 438 to 439 (465 to 466 in the PDF)";
const TAKEN_DOWN = `Not shown here. Read it in the guideline, ${PAGES}.`;
const MISPRINT = "Treatment not shown: a dose here may be misprinted. Use another source.";
const MINISTRY = 'href="https://health.gov.ng/hospital-services-policy/"';
const DOSE = "Ceftriaxone 50 mg/kg 12-hourly";
const TEST = "Placeholder investigation";

const shown = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("./useFetch", () => ({ useFetch: () => ({ data: shown.data, error: null, loading: false }) }));
vi.mock("./supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));

import type { SourceSection } from "./components/SourcePanel";

const { ConditionDetail } = await import("./pages/ConditionDetail");
const { SourcePanel } = await import("./components/SourcePanel");
const { api } = await import("./api/client");

const details = (treatment_taken_down?: boolean, investigations_taken_down = false, dose_may_be_misprinted = treatment_taken_down === undefined ? undefined : false) => ({
  id: 7, name: "Some condition", introduction: null, category: null, is_emergency: false, icd10_code: null, age_group: null,
  counts: { findings: 0, investigations: 0, treatments: 1, differentials: 0, complications: 0, safety_rules: 0, adverse_reactions: 0 },
  findings: [], investigations: [{ text: TEST, is_required: false }], differentials: [], complications: [], adverse_reactions: [], safety_rules: [],
  treatments: [{ treatment_type: "drug_instruction", drug_name: null, dose: null, route: null, duration: null, subtype: null, notes: DOSE }],
  treatment_taken_down, investigations_taken_down, dose_may_be_misprinted, book_pages: treatment_taken_down ? PAGES : null,
});

const source = (treatment_taken_down?: boolean, investigations_taken_down = false, dose_may_be_misprinted = treatment_taken_down === undefined ? undefined : false) => ({
  condition: { id: 7, name: "Some condition", introduction: null, source_field: "" },
  scoped_to_subtype: null, all_available_subtypes: [],
  findings: { by_subtype: {}, source_field: "" },
  investigations_pool: { items: [TEST], source_field: "" },
  treatments_pool: { by_type: { drug_instruction: [DOSE] }, source_field: "" },
  differentials_pool: { items: [], source_field: "" },
  complications_pool: { items: [], source_field: "" },
  safety_signals: { adverse_reactions_from_nstg: [], verified_safety_rules: [], source_fields: "" },
  extraction_metadata: { generated_by: "", step: 1, deterministic: true, llm_involved: false },
  treatment_taken_down, investigations_taken_down, dose_may_be_misprinted, book_pages: treatment_taken_down ? PAGES : null,
});

const page = (takenDown?: boolean, testsToo?: boolean, misprint?: boolean) => {
  shown.data = details(takenDown, testsToo, misprint);
  return renderToStaticMarkup(createElement(StaticRouter, { location: "/conditions/7" }, createElement(ConditionDetail)));
};
const panel = (takenDown?: boolean, testsToo?: boolean, misprint?: boolean, openSections: SourceSection[] = ["treatments", "investigations"]) =>
  renderToStaticMarkup(createElement(SourcePanel, { data: source(takenDown, testsToo, misprint), loading: false, error: null, openSections }));

describe.each([["the condition page", page], ["the panel beside the form", panel]])("%s", (_name, render) => {
  it("says the copy has gaps, and still shows the treatment", () => {
    const html = render(false);
    expect(html).toContain(GAPS);
    expect(html).toContain(DOSE);
    expect(html).not.toContain("Not shown here");
  });

  it("sends the reader to the book instead of showing a treatment that was taken down", () => {
    const html = render(true);
    expect(html).toContain(GAPS);
    expect(html.split(TAKEN_DOWN)).toHaveLength(2);
    expect(html).toContain(MINISTRY);
    expect(html).not.toContain(DOSE);
    expect(html).toContain(TEST);
  });

  it("does the same for investigations that were taken down", () => {
    const html = render(true, true);
    expect(html.split(TAKEN_DOWN)).toHaveLength(3);
    expect(html).not.toContain(TEST);
  });

  it("gives a doubtful dose its own reason, and does not send the reader to the book for it", () => {
    const html = render(true, false, true);
    expect(html.split(MISPRINT)).toHaveLength(2);
    expect(html).not.toContain(PAGES);
    expect(html).not.toContain("Read it in the guideline");
    expect(html).not.toContain(MINISTRY);
    expect(html).not.toContain(DOSE);
    expect(html).toContain(TEST);
  });

  it("does not call a dose misprinted when that is not the reason", () => {
    expect(render(true, true, false)).not.toContain("may be misprinted");
  });

  it("promises no check by a doctor", () => {
    expect(render(true, true)).not.toMatch(/doctor checks/i);
  });
});

it("the panel says so without the doctor having to open the section", () => {
  expect(panel(true, true, false, []).split(TAKEN_DOWN)).toHaveLength(3);
});

it("the condition page still shows the name", () => {
  expect(page(true, true)).toContain("Some condition");
});

describe("a copy the browser kept from before", () => {
  const kept = new Map<string, string>();
  let asked = 0;

  beforeEach(() => {
    kept.clear();
    asked = 0;
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.stubGlobal("fetch", async () => { asked++; return new Response(JSON.stringify(details(true)), { status: 200 }); });
  });

  const keep = (path: string, data: unknown, prefix = "cg_api_v3:") => kept.set(prefix + path, JSON.stringify({ at: Date.now(), data }));

  // Under the name used until the twelve pages were held back. One copy as that
  // server sent it, and one with every mark, which only the new name refuses.
  it.each([["as it was sent", true], ["with every mark on it", false]])("shows no dose from under the old name, on the page or in the panel (%s)", async (_n, unmarked) => {
    const old = (d: object) => (unmarked ? { ...d, dose_may_be_misprinted: undefined } : d);
    keep("/api/v1/conditions/7/details", old(details(false)), "cg_api_v2:");
    keep("/api/v1/conditions/7/source-material", old(source(false)), "cg_api_v2:");
    const without = <T extends { treatments?: unknown; treatments_pool?: unknown }>(d: T) =>
      ("treatments" in d ? { ...d, treatments: [] } : { ...d, treatments_pool: { by_type: {}, source_field: "" } });
    vi.stubGlobal("fetch", async (url: string) => {
      asked++;
      const now = String(url).includes("source-material") ? source(true, false, true) : details(true, false, true);
      return new Response(JSON.stringify(without(now)), { status: 200 });
    });

    shown.data = await api.conditionDetails(7);
    const onPage = renderToStaticMarkup(createElement(StaticRouter, { location: "/conditions/7" }, createElement(ConditionDetail)));
    const beside = renderToStaticMarkup(createElement(SourcePanel, { data: await api.sourceMaterial(7, null), loading: false, error: null, openSections: ["treatments"] }));
    for (const html of [onPage, beside]) {
      expect(html).not.toContain(DOSE);
      expect(html).toContain(MISPRINT);
    }
    expect(asked).toBe(2);
  });

  it("is not used if it was saved before treatments could be taken down", async () => {
    keep("/api/v1/conditions/7/details", details());
    keep("/api/v1/conditions/7/source-material", source());
    expect((await api.conditionDetails(7)).treatment_taken_down).toBe(true);
    await api.sourceMaterial(7, null);
    expect(asked).toBe(2);
  });

  it("is not used if it was saved before a doubtful dose could be held back", async () => {
    const { dose_may_be_misprinted: _d, ...olderDetails } = details(false);
    const { dose_may_be_misprinted: _s, ...olderSource } = source(false);
    keep("/api/v1/conditions/7/details", olderDetails);
    keep("/api/v1/conditions/7/source-material", olderSource);
    expect((await api.conditionDetails(7)).treatment_taken_down).toBe(true);
    await api.sourceMaterial(7, null);
    expect(asked).toBe(2);
  });

  it("is still used otherwise, so pages stay fast", async () => {
    keep("/api/v1/conditions/7/details", details(false));
    expect((await api.conditionDetails(7)).treatment_taken_down).toBe(false);
    expect(asked).toBe(0);
  });
});
