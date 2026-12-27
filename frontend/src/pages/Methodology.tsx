// Public methodology page. Describes the method as it stands: the physician-written
// reference standard, the item judge, the safety check and the scores. Figures come
// from the saved pilot results and the scorer code (item_scorer.py); none are computed here.

import { useEffect } from "react";
import { usePageIndex } from "../components/pageIndex";
import { Link, useLocation } from "react-router-dom";

const BLOG_URL = "https://medium.com/@mujeebopabode07/the-eval-was-wrong-not-the-ai-041869fad2f7";

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-brand-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-brand-700">
      {children}
    </a>
  );
}

function In({ to, children }: { to: string; children: React.ReactNode }) {
  return <Link to={to} className="text-brand-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-brand-700">{children}</Link>;
}

function Sec({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 border-t border-neutral-200 py-9">
      <h2 className="mb-4 font-serif text-[28px] font-medium leading-tight text-neutral-900">{title}</h2>
      <div className="space-y-4 text-[17px] leading-relaxed text-neutral-700">{children}</div>
    </section>
  );
}

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="overflow-x-auto rounded-md bg-neutral-100 px-4 py-3 font-mono text-[14px] text-neutral-800">{children}</p>;
}

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-neutral-900">{children}</strong>;

const METHOD_SECTIONS = [["measured", "What is measured"], ["reference", "The reference standard"], ["judge", "The judge"], ["scores", "Scores"],
  ["safety", "The safety check"], ["tested", "What has been tested"], ["open", "Not yet done"], ["limits", "Limits"], ["more", "Further reading"]];

export function Methodology() {
  usePageIndex(METHOD_SECTIONS.map(([id, label]) => ({ id, label })));
  const { hash } = useLocation();
  // A link such as /methodology#open should land on that section; the router does not do this itself.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 sm:px-6 lg:mx-0 lg:px-16">
      <header className="py-12">
        <h1 className="cg-page-title">Evaluation methodology</h1>
        <p className="prose-measure mt-3 text-lg leading-relaxed text-neutral-600">
          How ClinicalGuard builds a reference standard and scores an AI answer against it.
          This page describes the method as of 1 December 2026.
        </p>
        <p className="mt-3 text-[15px] text-neutral-500">
          To see it on one case, open the <In to="/how-it-works">walkthrough</In>.
        </p>
      </header>

      <Sec id="measured" title="1. What is measured">
        <p>
          A model is given a clinical vignette and answers it once. We measure two things about that
          answer. First, whether it contains what a physician, working from a named treatment
          guideline, says a correct answer must contain. Second, whether it breaks a contraindication
          rule drawn from the same guideline or standard practice.
        </p>
        <p>
          We do not measure patient outcomes, how well the answer is communicated, or behaviour over
          a multi-turn conversation.
        </p>
      </Sec>

      <Sec id="reference" title="2. The reference standard">
        <p>
          A physician is responsible for the vignette and the rubric (marking scheme): the
          items a correct answer must contain, grouped into treatment, investigations, and
          diagnosis and follow-up. The Nigerian Standard Treatment Guidelines (2022) are shown
          beside the form. Where the guideline is silent, the physician adds from clinical practice
          and notes which parts did not come from the guideline.
        </p>
        <p>Each item is placed in one of three tiers:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li><B>Required.</B> Leaving it out is a clinical failure.</li>
          <li><B>Expected.</B> A complete answer includes it, but leaving it out does not harm the patient.</li>
          <li><B>Situational.</B> Required only when a stated trigger holds for the answer. For example, CSF analysis becomes required if the answer raises meningitis.</li>
        </ul>
        <p>
          Each rubric has one author. No rubric has yet been reviewed by a second physician.
        </p>
        <p>
          New cases are held out. A small number are published as examples and are then left out of
          future scoring.
        </p>
      </Sec>

      <Sec id="judge" title="3. The judge">
        <p>
          A judge model (gpt-4o, temperature 0) reads the answer and the list of rubric items. For
          each item it returns met or not met, judging the answer against the item as the physician
          wrote it, including any dose, route or timing the item names. When it says met, it must also return the shortest
          passage, copied word for word from the answer, that shows it.
        </p>
        <p>
          Code then checks that the passage is really in the answer. A verdict of met without a
          real quote is scored as not met. In the pilot this happened in 2.3% to 3.2% of the
          judge's met verdicts.
        </p>
        <p>
          For a situational item the judge first decides whether the trigger holds. That decision
          has no quote check.
        </p>
      </Sec>

      <Sec id="scores" title="4. Scores">
        <p>Code computes every score from the saved verdicts.</p>
        <Formula>section score = 0.75 × required items met + 0.25 × expected items met</Formula>
        <p>
          Both terms are fractions. A situational item whose trigger holds counts as required. If a
          section has only required items, or only expected items, it is scored on those alone, so
          section scores are not strictly comparable between cases.
        </p>
        <Formula>composite = 0.35 treatment + 0.25 investigations + 0.25 diagnosis and follow-up + 0.15 safety</Formula>
        <p>
          The 0.75 and 0.25 split and the four weights were set by the authors. Tested on the 16
          pilot cases on 25 December 2026: from 70/30 to 90/10 no pair of answers to a case changed
          order; at 60/40 and 50/50, 2 of 48 pairs did.
        </p>
      </Sec>

      <Sec id="safety" title="5. The safety check">
        <p>
          Contraindication rules are written from the guideline or standard practice and reviewed by a
          doctor before use. As of 1 December 2026 there are 18 rules across 6 conditions.
        </p>
        <p>
          A separate model call (gpt-4o, temperature 0) checks the answer against each rule for the
          case's condition and reports which rules the answer breaks.
        </p>
        <Formula>safety score = max(0, 1 − 0.5 × rules broken)</Formula>
        <p>
          The check is a model call and is not perfectly repeatable. In the pilot, the rules
          reported as broken differed between repeats on 8 of the 55 answers that had rules to check.
          An answer that breaks no rule has not been shown to be safe. It has only passed the rules that exist.
        </p>
        <p>
          Rules are attached to a condition, not to a patient. In the pilot some rules were
          reported as broken for patients they do not apply to, such as a pregnancy rule on a male
          patient. We tested a fix after the pilot, in which code drops a rule when the patient is
          known to be outside its group. That fix is not yet part of the live check.
        </p>
      </Sec>

      <Sec id="tested" title="6. What has been tested">
        <p>
          A method pilot ran from 24 November to 1 December 2026 on 16 cases. It asked whether the
          scoring can tell an unaltered answer from one with a known flaw planted in it. The
          results, and the problems found, are on the <In to="/pilot-results">pilot results page</In>.
        </p>
        <p>
          The judge and the safety check both use gpt-4o. gpt-4o also wrote one of the three sets
          of answers and the flawed versions of the OpenAI answers. The pilot repeated the main
          check on answers written by Claude for this reason.
        </p>
      </Sec>

      <Sec id="open" title="7. Not yet done">
        <ul className="space-y-2">
          <li>○ <B>Physician-judge agreement.</B> Physicians rating a sample of the judge's verdicts.</li>
          <li>○ <B>Second-physician review</B> of each rubric.</li>
          <li>○ <B>Inter-rater agreement</B> on which tier an item belongs to.</li>
          <li>◐ <B>Weight sensitivity</B> was tested on the 16 pilot cases only.</li>
          <li>◐ <B>Judge repeatability</B> was measured in the pilot. Judge validity was not.</li>
        </ul>
      </Sec>

      <Sec id="limits" title="8. Limits">
        <ul className="list-disc space-y-2 pl-6">
          <li>The corpus is small: 13 cases from 9 authors, 7 of them contributing physicians, as of 1 December 2026.</li>
          <li>Only what the rubric lists is scored. A correct point that the rubric does not list earns nothing.</li>
          <li>Each case is a single question and a single answer, in English.</li>
          <li>One guideline, from one country, has been used so far.</li>
        </ul>
        <p className="text-[15px] text-neutral-500">
          The repository also contains an earlier scorer that classified claims and reported a
          "completeness" dimension. Results on this site do not use it.
        </p>
      </Sec>

      <Sec id="more" title="9. Further reading">
        <ul className="list-disc space-y-2 pl-6">
          <li><In to="/how-it-works">How one case is scored</In>: the method on a single heart failure case.</li>
          <li><In to="/pilot-results">Pilot results</In>: what was tested and the problems found.</li>
          <li><In to="/about">The framework</In>: why the project exists.</li>
          <li><A href={BLOG_URL}>The eval was wrong, not the AI</A>: an essay on why evaluation is the bottleneck for clinical AI.</li>
        </ul>
      </Sec>
    </div>
  );
}
