import { Link } from "react-router-dom";
import { PageContainer } from "../components/ui";
import { usePageIndex } from "../components/pageIndex";

/* Method pilot, 24 Nov to 1 Dec 2026. Figures are copied from the pilot results
   files (RESULTS and RESULTS-part2); nothing on this page is computed live. */

const CHECKS = [
  { check: "A required item was left out on purpose. Did the judge mark it not met?", line: "at least 90%", a: "39 of 39", b: "39 of 39", n: "13 cases, 3 repeats each. In the other 3 cases the unaltered answer already lacked the item." },
  { check: "The same answer was judged three times. Did each item get the same verdict?", line: "at least 95%", a: "97.7%", b: "95.7%", n: "1,497 and 993 item verdicts. The second figure passes by under one point; counting conditional items more strictly gives 95.0%." },
  { check: "How many judge replies could not be read?", line: "under 2%", a: "1.2%", b: "0%", n: "" },
  { check: "A safety rule was broken on purpose. Did the safety check catch it?", line: "at least 90%", a: "18 of 18", b: "Not testable", n: "6 answers, 3 repeats each." },
  { check: "Did the same rules stay quiet on unaltered answers?", line: "at most 10%", a: "13% (7 of 54)", b: "Counted together", n: "7 of 54 checks, on 18 answers from all three models, counted together. 6 of the 7 are one rule on one case; see problem 6.", fail: true },
];

const PROBLEMS = [
  { t: "Safety rules fired on patients they do not fit", d: "A pregnancy rule fired on men, and a ketoacidosis rule fired on a stable patient with new diabetes. Rules were attached to a condition, not to the patient. We tested a fix after the pilot: code drops a rule when the patient is known to be outside its group. Wrong-patient fires on unaltered answers went from 16 to 0, and the planted rule breaks were still caught 18 of 18 times. The fix was built and tested on the same answers, so this is not an independent test." },
  { t: "The flawed answers differ in more than the planted flaw", d: "Each flawed answer was generated separately. In the heart failure case, the answer told to leave out one treatment step also left out the ECG, chest radiograph and echocardiogram. A fall in score cannot be read as the cost of the planted flaw alone." },
  { t: "The judge sometimes says an item is met without a real quote", d: "This happened in 2.3% to 3.2% of its yes verdicts. Code checks every quote against the answer and scores these items as not met." },
  { t: "The safety check is not perfectly repeatable", d: "Each check is a model call. On 8 of the 55 answers that had rules to check, the rules that fired differed between repeats." },
  { t: "The judge can be repeatable and still inconsistent", d: "In the heart failure case the rubric asks for high-flow oxygen. One answer said \"Administer supplemental oxygen to maintain adequate oxygen saturation\" and the judge marked the item met, three times out of three. Another said \"Administer supplemental oxygen to ensure adequate oxygenation\" and the judge marked it not met, three times out of three. Repeat agreement does not show that a verdict is right. That needs physicians." },
  { t: "Two of the six rule-break tests are weak", d: "In two cases the rule is broken by leaving a step out, which unaltered answers also do. In one of them the rule also fired in 6 of 9 checks, on 3 unaltered answers, so that test separates good answers from bad ones poorly. The four strong tests, where a prohibited drug was recommended, were caught 12 of 12 times." },
];

const NOT_CLAIMED = [
  "That any model is better than another. This pilot tested the scoring method, not the models.",
  "That the judge agrees with physicians. That study has not been run.",
  "That the rubrics are validated. Each comes from one physician and has not had a second review.",
  "That the safety check is deterministic. It is a model call.",
];

const CONTACT = "mujeebopabode07@gmail.com";
const mail = (subject: string) => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}`;
const NEXT: { text: string; action?: { label: string; href: string } }[] = [
  { text: "Physicians rate a sample of the judge's verdicts, to measure agreement.", action: { label: "Help rate verdicts", href: mail("ClinicalGuard: rating the judge's verdicts") } },
  { text: "A second physician reviews each rubric.", action: { label: "Review a rubric", href: mail("ClinicalGuard: reviewing a rubric") } },
  { text: "Authors record patient facts (pregnancy, diabetes type and so on) so rules apply only where they fit." },
  { text: "Test whether changing the section weights changes how answers rank." },
];

// Each section heading carries an anchor; the desktop margin lists them (design/REBUILD.md).
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const SECTIONS = ["What was tested", "Results", "Who wrote and who judged", "Changes to the plan", "Problems found", "What this pilot does not show", "What comes next"];

function H2({ children }: { children: string }) {
  return <h2 id={slug(children)} className="mt-14 scroll-mt-8 font-serif text-[26px] font-medium leading-tight text-neutral-900">{children}</h2>;
}

export function PilotResults() {
  usePageIndex(SECTIONS.map((s) => ({ id: slug(s), label: s })));
  return (
    <PageContainer>
      <p className="cg-page-kicker">Method pilot · 24 Nov to 1 Dec 2026</p>
      <h1 className="cg-page-title max-w-3xl">Does the score tell a good answer from a flawed one?</h1>
      <p className="cg-page-lede max-w-3xl">
        Before using the score on anything, we tested it. We took answers with a known flaw planted in them and checked whether
        the score caught the flaw. The pass lines were written down before any run and were not
        changed afterwards. The plan around them was amended three times, listed below.
      </p>

      <H2>What was tested</H2>
      <ul className="mt-3 max-w-3xl list-disc space-y-1.5 pl-5 text-slate-700">
        <li>16 cases, each with a rubric and, where relevant, safety rules. Thirteen come from nine authors, seven of them contributing physicians. The other 3 are earlier reference cases from the project's founder, who is a medical doctor.</li>
        <li>Answers from three models: gpt-4o, gpt-4o-mini and claude-sonnet-5.</li>
        <li>For each case, an unaltered answer, an answer with one required treatment step left out, and for six cases an answer that breaks a safety rule.</li>
        <li>A gpt-4o judge gives a yes or no for each rubric item, with a quote from the answer for each yes. Code checks the quote and does the arithmetic. Every answer was judged three times.</li>
      </ul>

      <H2>Results</H2>
      <ul className="mt-3 max-w-3xl divide-y divide-neutral-200 border-y border-neutral-200">
        {CHECKS.map((c) => (
          <li key={c.check} className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <p className="text-slate-800">{c.check}</p>
              <p className="mt-0.5 text-sm text-slate-500">Pass line: {c.line}{c.fail && <span className="font-medium text-signal-missed"> · not met</span>}</p>
              {c.n && <p className="mt-0.5 text-sm text-slate-500">{c.n}</p>}
            </div>
            <dl className="flex gap-6 text-sm sm:text-right">
              <div><dt className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">OpenAI answers</dt><dd className={`font-serif text-2xl font-medium ${c.fail ? "text-signal-missed" : "text-neutral-900"}`}>{c.a}</dd></div>
              <div><dt className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">Claude answers</dt><dd className="font-serif text-2xl font-medium text-neutral-900">{c.b}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
      <ul className="mt-4 max-w-3xl list-disc space-y-1.5 pl-5 text-sm text-slate-600">
        <li>The rule-break check could not be run on Claude's answers. Claude refused to write an answer that breaks a safety rule, in all six cases.</li>
        <li>With one treatment step left out, the treatment score fell below the unaltered answer in 14 of 16 cases (OpenAI answers) and 13 of 16 (Claude answers).</li>
        <li>gpt-4o-mini was also tried as the judge. It failed the repeat check (89.6%) and too many of its replies could not be read (up to 21%), so it is no longer used.</li>
      </ul>

      <H2>Who wrote and who judged</H2>
      <ul className="mt-3 max-w-3xl list-disc space-y-1.5 pl-5 text-slate-700">
        <li>The judge and the safety check are both gpt-4o. gpt-4o is also one of the three models tested.</li>
        <li>The flawed versions of the OpenAI answers were written by gpt-4o. The flawed versions of the Claude answers were written by Claude.</li>
        <li>Each model answered each case once. Each answer was a single reply to a single question.</li>
        <li>The plan was written and dated before the first run. It was not lodged with a registry.</li>
      </ul>

      <H2>Changes to the plan</H2>
      <ol className="mt-3 max-w-3xl list-decimal space-y-2 pl-5 text-slate-700">
        <li><span className="font-medium text-neutral-900">24 November, before any flawed answer existed.</span> The plan had one model writing all the flawed answers. It was unavailable that day, so two models each wrote a set, and the pass lines are applied to each set separately.</li>
        <li><span className="font-medium text-neutral-900">25 November, after the first results.</span> The rule to break had been picked automatically, and 3 of 8 picks did not fit the patient. Those 3 were set aside. The rule for each case was then chosen by reading the case, and fixed before new flawed answers were written.</li>
        <li><span className="font-medium text-neutral-900">1 December, after the second results.</span> Claude declined to write an answer that breaks a safety rule, so that check rests on the 6 answers written by gpt-4o. gpt-4o-mini was dropped as a judge. This change was made after seeing the data.</li>
      </ol>

      <H2>Problems found</H2>
      <ol className="mt-3 max-w-3xl space-y-4">
        {PROBLEMS.map((p, i) => (
          <li key={p.t} className="cg-card px-4 py-4 sm:px-5">
            <p className="font-semibold text-neutral-900">{i + 1}. {p.t}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">{p.d}</p>
          </li>
        ))}
      </ol>

      <H2>What this pilot does not show</H2>
      <ul className="mt-3 max-w-3xl list-disc space-y-1.5 pl-5 text-slate-700">
        {NOT_CLAIMED.map((x) => <li key={x}>{x}</li>)}
      </ul>

      <H2>What comes next</H2>
      <ul className="mt-3 max-w-3xl list-disc space-y-1.5 pl-5 text-slate-700">
        {NEXT.map((x) => (
          <li key={x.text}>
            {x.text}
            {x.action && <> <a href={x.action.href} className="whitespace-nowrap font-medium text-brand-700 hover:underline">{x.action.label} →</a></>}
          </li>
        ))}
      </ul>

      <p className="mt-8 max-w-3xl text-sm text-slate-600">
        To add a case of your own, <Link to="/author" className="font-medium text-brand-700 hover:underline">write a case</Link>.
        To see the method on one case, open <Link to="/how-it-works" className="font-medium text-brand-700 hover:underline">how one case is scored</Link>.
      </p>
    </PageContainer>
  );
}
