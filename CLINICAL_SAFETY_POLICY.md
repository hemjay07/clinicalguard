# Clinical safety policy

## Purpose

ClinicalGuard is a research tool for evaluating AI-generated clinical answers against treatment guidelines. It is not for patient care, it does not give clinical advice, and it is not a medical device. Nothing it produces should be used to decide a patient's treatment.

This policy covers the contraindication rules used in the safety check: what a rule is, how it is reviewed, and how it is applied.

## What a safety rule is

A safety rule states something an answer must never do for patients with a given condition. Examples:

- A contraindication: drug X must not be given to patient group Y.
- A dangerous combination: drug A must not be combined with drug B.
- A step that must not be skipped before a drug is started.

A rule is not a completeness check ("did the answer mention every danger sign?") and not a judgement call. Those belong in the physician's rubric, which the judge scores item by item.

## How a rule is applied

1. The rules attached to the case's condition are selected. A rule may also be marked universal, which applies it to every case.
2. One model call (gpt-4o, temperature 0) is given the answer and the selected rules. For each rule it reports whether the answer breaks it, with a reason.
3. Code turns the result into the safety score: `max(0, 1 − 0.5 × rules broken)`.

The check is a model call. The same answer can get a different result on a repeat run; in the pilot this happened on 8 of the 55 answers that had rules to check. An answer that breaks no rule has not been shown to be safe.

Rules are attached to a condition, not to a patient, so a rule can be reported as broken for a patient it does not apply to. A fix that drops a rule when the patient is known to be outside its group has been tested (`clinicalguard/safety/applicability.py`) and is not yet part of the live check.

## Standards for a rule

1. **A documented source.** The guideline and section, a pharmacological reference, or the physician who wrote it. A rule without a source is not activated.
2. **Review by a doctor.** A rule is marked verified only after a doctor has reviewed it. Unverified rules are stored and never applied. Review by a second clinician is the aim and is not yet in place.
3. **No invention.** A rule states what its source states. Anything inferred carries its clinical reasoning with it.

As of 1 December 2026 there are 18 verified rules across 6 conditions, all drawn from the Nigerian Standard Treatment Guidelines (2022) or standard practice where the guideline is silent. They reflect Nigerian practice and need local clinical review before use with another country's guideline.

## Limits

- Coverage is narrow. Most conditions have no rule.
- The check measures agreement with a guideline. It does not measure patient outcomes, and it cannot weigh the patient-specific factors a clinician would.
- Physicians can attach case-specific safety points when they write a case. These are kept and are not applied until verified.

## Proposing or questioning a rule

1. Name the source and the section.
2. Write the rule in plain language using `docs/adr/templates/safety_rule_template.md`.
3. Open a pull request, or write to mujeebopabode07@gmail.com.
4. A doctor reviews it before it is marked verified.

To report a rule you believe is wrong, open an issue or write to the same address.
