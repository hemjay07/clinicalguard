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
  expect(text).toContain("writes the vignette about an invented patient");
  expect(text).not.toContain("real clinical scenario");
});
