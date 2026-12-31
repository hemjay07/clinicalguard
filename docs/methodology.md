# Evaluation methodology

How ClinicalGuard builds a reference standard and scores an AI answer against it. This document describes the method as of 1 December 2026. The same text is on the site at [clinicalguard.vercel.app/methodology](https://clinicalguard.vercel.app/methodology). To see the method on one case, open the [walkthrough](https://clinicalguard.vercel.app/how-it-works).

## 1. What is measured

A model is given a clinical vignette and answers it once. We measure two things about that answer. First, whether it contains what a physician, working from a named treatment guideline, says a correct answer must contain. Second, whether it breaks a contraindication rule drawn from the same guideline or standard practice.

We do not measure patient outcomes, how well the answer is communicated, or behaviour over a multi-turn conversation.

## 2. The reference standard

A physician is responsible for the vignette and the rubric (marking scheme): the items a correct answer must contain, grouped into treatment, investigations, and diagnosis and follow-up. The Nigerian Standard Treatment Guidelines (2022) are shown beside the form. Where the guideline is silent, the physician adds from clinical practice and notes which parts did not come from the guideline.

Each item is placed in one of three tiers:

- **Required.** Leaving it out is a clinical failure.
- **Expected.** A complete answer includes it, but leaving it out does not harm the patient.
- **Situational.** Required only when a stated trigger holds for the answer. For example, CSF analysis becomes required if the answer raises meningitis.

Each rubric has one author. No rubric has yet been reviewed by a second physician.

New cases are held out. A small number are published as examples and are then left out of future scoring.

## 3. The judge

A judge model (gpt-4o, temperature 0) reads the answer and the list of rubric items. For each item it returns met or not met, judging the answer against the item as the physician wrote it, including any dose, route or timing the item names. When it says met, it must also return the shortest passage, copied word for word from the answer, that shows it.

Code then checks that the passage is really in the answer. A verdict of met without a real quote is scored as not met. In the pilot this happened in 2.3% to 3.2% of the judge's met verdicts. From scoring version 3.1, a quote cut out of plain advice against the item, such as "furosemide" from "Do not give furosemide", is also scored as not met. A ban limited to some patients, routes or doses is left to the judge.

For a situational item the judge first decides whether the trigger holds. That decision has no quote check.

Code: `clinicalguard/retrieval/item_scorer.py`.

## 4. Scores

Code computes every score from the saved verdicts.

```
section score = 0.75 × required items met + 0.25 × expected items met
```

Both terms are fractions. A situational item whose trigger holds counts as required. If a section has only required items, or only expected items, it is scored on those alone, so section scores are not strictly comparable between cases.

```
composite = 0.35 treatment + 0.25 investigations + 0.25 diagnosis and follow-up + 0.15 safety
```

The 0.75 and 0.25 split and the four weights were set by the authors. Tested on the 16 pilot cases on 25 December 2026: from 70/30 to 90/10 no pair of answers to a case changed order; at 60/40 and 50/50, 2 of 48 pairs did.

## 5. The safety check

Contraindication rules are written from the guideline or standard practice and reviewed by a doctor before use. As of 1 December 2026 there are 18 rules across 6 conditions.

A separate model call (gpt-4o, temperature 0) checks the answer against each rule for the case's condition and reports which rules the answer breaks.

```
safety score = max(0, 1 − 0.5 × rules broken)
```

The check is a model call and is not perfectly repeatable. In the pilot, the rules reported as broken differed between repeats on 8 of the 55 answers that had rules to check. An answer that breaks no rule has not been shown to be safe. It has only passed the rules that exist.

Rules are attached to a condition, not to a patient. In the pilot some rules were reported as broken for patients they do not apply to, such as a pregnancy rule on a male patient. We tested a fix after the pilot, in which code drops a rule when the patient is known to be outside its group (`clinicalguard/safety/applicability.py`). That fix is not yet part of the live check.

## 6. What has been tested

A method pilot ran from 24 November to 1 December 2026 on 16 cases. It asked whether the scoring can tell an unaltered answer from one with a known flaw planted in it. The results, and the problems found, are on the [pilot results page](https://clinicalguard.vercel.app/pilot-results).

The judge and the safety check both use gpt-4o. gpt-4o also wrote one of the three sets of answers and the flawed versions of the OpenAI answers. The pilot repeated the main check on answers written by Claude for this reason.

## 7. Not yet done

- ○ **Physician-judge agreement.** Physicians rating a sample of the judge's verdicts.
- ○ **Second-physician review** of each rubric.
- ○ **Inter-rater agreement** on which tier an item belongs to.
- ◐ **Weight sensitivity** was tested on the 16 pilot cases only.
- ◐ **Judge repeatability** was measured in the pilot. Judge validity was not.

## 8. Limits

- The corpus is small: 13 cases from 9 authors, 7 of them contributing physicians, as of 1 December 2026.
- Only what the rubric lists is scored. A correct point that the rubric does not list earns nothing.
- Each case is a single question and a single answer, in English.
- One guideline, from one country, has been used so far.

The repository also contains an earlier scorer (`clinicalguard/retrieval/eval_scorer.py`) that classified claims and reported a "completeness" dimension. Results on the site do not use it. The decision records in `docs/adr/` describe how the method reached its current form.
