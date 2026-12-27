import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("the pilot's unmet check is counted in checks, not answers", () => {
  for (const page of ["Home", "PilotResults"]) {
    const text = readFileSync(`src/pages/${page}.tsx`, "utf8");
    expect(text).toContain("7 of 54 checks, on 18 answers");
    expect(text).not.toMatch(/7 of 54 (unaltered )?answers/);
  }
  const pilot = readFileSync("src/pages/PilotResults.tsx", "utf8");
  expect(pilot).toContain("fired in 6 of 9 checks, on 3 unaltered answers");
  expect(pilot).not.toContain("6 of 9 unaltered answers");
});

it("the method page does not say the patients are real", () => {
  const text = readFileSync("src/pages/HowItWorks.tsx", "utf8");
  expect(text).toContain("vignette about an invented patient");
  expect(text).not.toContain("real clinical scenario");
});

it("no page invites doctors to rate verdicts, or says the weights were never tested", () => {
  const read = (f: string) => readFileSync(f, "utf8");
  for (const f of ["src/pages/PilotResults.tsx", "src/pages/About.tsx", "../README.md", "../CONTRIBUTING.md"]) {
    expect(read(f)).not.toMatch(/Help rate verdicts|(or|and) (to )?rat(e|ing)\s+a sample of the judge's verdicts/);
  }
  for (const f of ["src/pages/Methodology.tsx", "../docs/methodology.md"]) {
    expect(read(f)).not.toMatch(/not been\s+tested against other weightings/);
    // The figures of his public reply of 25 December. The random-weights median has no saved output, so it is not quoted.
    expect(read(f).replace(/\s+/g, " ")).toContain("from 70/30 to 90/10 no pair of answers to a case changed order; at 60/40 and 50/50, 2 of 48 pairs did.");
    expect(read(f)).not.toMatch(/median/);
  }
  // The status table is dated 1 December; a row about a later test carries its own date.
  expect(read("../README.md")).toContain("tested on the 16 pilot cases only, 25 December 2026 |");
  expect(read("src/pages/PilotResults.tsx")).not.toContain("changing the section weights");
  expect(read("src/pages/PilotResults.tsx")).toContain("went from 15 to 0");
  expect(read("src/data/how-it-works.json")).not.toContain('"state": "not started",\n   "what": "The stored verdicts');
});
