// The framework page, for researchers and outreach contacts: why the project
// exists, what it does, where it stands, and how to contribute. The method itself
// is on /methodology; this page is the argument.

import { Link } from "react-router-dom";
import { usePageIndex } from "../components/pageIndex";
import { api } from "../api/client";
import { useFetch } from "../useFetch";

const GITHUB_URL = "https://github.com/hemjay07/clinicalguard";
const ADR_URL = `${GITHUB_URL}/tree/main/docs/adr`;
const CONTACT = "mujeebopabode07@gmail.com";
const BLOG_URL = "https://medium.com/@mujeebopabode07/the-eval-was-wrong-not-the-ai-041869fad2f7";
const PENDA_URL = "https://www.nature.com/articles/s44360-026-00082-5";
const NOHARM_URL = "https://arxiv.org/abs/2512.01241v4";

function Cite({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-brand-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-brand-700">
      {children}
    </a>
  );
}

function Section({ id, title, children }: { id?: string; title?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-neutral-200 py-12">
      {title && <h2 className="mb-5 font-serif text-[28px] font-medium leading-tight text-neutral-900">{title}</h2>}
      <div className="prose-measure space-y-4 text-[17px] leading-relaxed text-neutral-700">{children}</div>
    </section>
  );
}

const ABOUT_SECTIONS = [["why", "Why it exists"], ["what", "What it does"], ["status", "Status"], ["contribute", "Contribute"], ["resources", "Resources"]];

export function About() {
  usePageIndex(ABOUT_SECTIONS.map(([id, label]) => ({ id, label })));
  const conditions = useFetch(() => api.listConditions(), []);
  const safety = useFetch(() => api.safetyRules(), []);
  const cases = useFetch(() => api.evalCaseCount(), []);

  const nConditions = conditions.data ? conditions.data.length : "251";
  const nSafety = safety.data ? safety.data.length : "18";
  const nCases = cases.data ? String(cases.data.count) : "…";

  const L = "text-brand-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-brand-700";
  const B = "font-semibold text-neutral-900";
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6 lg:mx-0 lg:px-16">
      <header className="py-12">
        <Link to="/" className="text-sm font-medium text-brand-700 hover:underline">← Back</Link>
        <h1 className="cg-page-title mt-4">The framework</h1>
        <p className="prose-measure mt-3 text-xl leading-relaxed text-neutral-600">
          ClinicalGuard is an open-source framework for evaluating clinical AI in low- and
          middle-income countries, piloted on Nigeria's Standard Treatment Guidelines.
        </p>
      </header>

      {/* From lg up the margin lists these sections, so this row is for smaller screens. */}
      <nav className="flex flex-wrap gap-x-2 gap-y-1 border-y border-neutral-200 py-3 text-sm text-neutral-500 lg:hidden">
        {[
          ["#why", "Why it exists"],
          ["#what", "What it does"],
          ["#status", "Status"],
          ["#contribute", "Contribute"],
          ["#resources", "Resources"],
        ].map(([href, label], i) => (
          <span key={href}>
            {i > 0 && <span className="mr-2 text-neutral-300">·</span>}
            <a href={href} className="hover:text-brand-700">{label}</a>
          </span>
        ))}
      </nav>

      <Section id="why" title="Why it exists">
        <p>
          In a setting without deployment data or research infrastructure, a written guideline and
          a few trained doctors are what you actually have.
        </p>
        <p>
          General competence in medical AI is saturating. The open question is whether that
          competence is applied correctly in a specific place: under that country's guideline, with
          the drugs and tests available there. Two recent studies show why this matters.
        </p>
        <div className="not-prose my-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 bg-white p-5">
            <div className="font-serif text-3xl font-bold text-neutral-900">58% vs 22%</div>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              In a 1,469-encounter evaluation across 16 Kenyan primary care clinics, clinicians
              acted on 58% of the tool's <strong className={B}>harmful</strong> recommendations
              and 22% of its beneficial ones. In 25% of encounters they continued a potentially
              harmful course of action despite helpful guidance from the tool.
            </p>
            <p className="mt-2 text-xs text-neutral-500"><Cite href={PENDA_URL}>Korom et al., Nature Health 2026</Cite></p>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-white p-5">
            <div className="font-serif text-3xl font-bold text-neutral-900">Over 80%</div>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              Across 12,747 expert annotations, errors of omission (what the AI failed to say)
              accounted for more than 80% of <strong className={B}>severe</strong> errors
              in AI-generated clinical recommendations.
            </p>
            <p className="mt-2 text-xs text-neutral-500"><Cite href={NOHARM_URL}>Wu et al., NOHARM, arXiv:2512.01241v4</Cite></p>
          </div>
        </div>
        <p>
          Testing for this has usually needed a large physician panel. NOHARM, the second study
          above, used 29 physicians. Most teams building clinical AI in low- and middle-income
          countries cannot assemble one.
        </p>
        <p>
          ClinicalGuard is a way to evaluate credibly with a national guideline and individual
          physicians working on their own time. Nigeria is the pilot.
        </p>
        <p>
          Evaluation is the foundation. Once you can measure whether an AI meets the local
          standard, you can start to close the gap.
        </p>
      </Section>

      <Section id="what" title="What it does">
        <p>
          <strong className={B}>It takes a treatment guideline as structured data.</strong> The
          first is the Nigerian Standard Treatment Guidelines (2022), with {nConditions} conditions
          ingested. Another guideline needs only a new adapter.
        </p>
        <p>
          <strong className={B}>Physicians write the reference standard.</strong> A physician
          writes a clinical vignette and the rubric (marking scheme) for a correct answer, with the
          guideline beside them. No language model writes any part of it.
        </p>
        <p>
          <strong className={B}>AI answers are scored against it.</strong> A judge model checks
          each rubric item and must quote the answer to support a verdict. A separate check looks
          for broken contraindication rules, of which there are {nSafety}, each reviewed by an MD.
          Code computes the scores.
        </p>
        <p>
          The <Link to="/how-it-works" className={L}>walkthrough</Link> follows one case through
          every step. The <Link to="/methodology" className={L}>methodology</Link> gives the rules
          and formulas.
        </p>
      </Section>

      <Section id="status" title="Status">
        <div className="not-prose grid grid-cols-3 gap-4">
          {[
            [nConditions, "Guideline conditions ingested"],
            [nSafety, "MD-reviewed safety rules"],
            [nCases, "Physician-written cases"],
          ].map(([value, label]) => (
            <div key={label} className="rounded-lg border border-neutral-200 bg-white p-5 text-center">
              <div className="font-serif text-3xl font-bold text-brand-700">{value}</div>
              <div className="mt-1 text-xs text-neutral-500">{label}</div>
            </div>
          ))}
        </div>
        <ul className="not-prose mt-6 space-y-2.5 text-[16px] leading-relaxed text-neutral-700">
          {[
            ["●", "Case authoring tool, in use by physicians."],
            ["●", "Method pilot on 16 cases: can the score tell an unaltered answer from one with a planted flaw?", "/pilot-results", "Results"],
            ["○", "Four validation studies, including physician agreement with the judge and second-physician review of rubrics.", "/methodology#open", "The list"],
            ["○", "A deployment's own rules (formulary, available tests, local protocols) as a third layer. This needs an institutional partner."],
            ["○", "A second guideline, from another country."],
          ].map(([mark, text, to, label]) => (
            <li key={text} className="flex gap-3">
              <span className="w-4 flex-none text-brand-700" aria-hidden>{mark}</span>
              <span>{text}{to && <> <Link to={to} className={L}>{label}</Link>.</>}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-neutral-500">● done · ○ not yet run</p>
      </Section>

      <Section id="contribute" title="Contribute">
        <p>
          If you are a physician, you can write a case now from the{" "}
          <Link to="/author" className={L}>authoring page</Link>. Everyone whose case is accepted
          into the study is named in the acknowledgements of the research paper.
        </p>
        <p>
          The validation studies also need physicians: to review a colleague's rubric, or to
          rate a sample of the judge's verdicts. If you can help with either, or you work on
          clinical AI evaluation and want to compare methods, write
          to <a href={`mailto:${CONTACT}`} className={L}>{CONTACT}</a>.
        </p>
      </Section>

      <Section id="resources" title="Resources">
        <ul className="space-y-2">
          <li><Link to="/how-it-works" className={L}>How it works</Link><span className="text-neutral-500">: one case, followed from the vignette to the score.</span></li>
          <li><Link to="/methodology" className={L}>Methodology</Link><span className="text-neutral-500">: the reference standard, the judge, the scores and the limits.</span></li>
          <li><Link to="/pilot-results" className={L}>Pilot results</Link><span className="text-neutral-500">: what was tested and the problems found.</span></li>
          <li><Cite href={BLOG_URL}>The eval was wrong, not the AI</Cite><span className="text-neutral-500">: an essay on why evaluation is the bottleneck for clinical AI.</span></li>
          <li><Cite href={GITHUB_URL}>Source code</Cite><span className="text-neutral-500"> and <Cite href={ADR_URL}>decision records</Cite>.</span></li>
        </ul>
      </Section>

      <footer className="border-t border-neutral-200 pt-8 text-sm text-neutral-500">
        <p>Code under the MIT License.</p>
        <p className="mt-1">
          Abdulmujeeb Opabode, MD (University of Ibadan, 2025) · Abdulquddus Ajibade, MD (Senior AI
          Engineer at Ciba Health)
        </p>
      </footer>
    </div>
  );
}
