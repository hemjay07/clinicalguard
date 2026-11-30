# Clinical Safety Policy

## Purpose

ClinicalGuard is a clinical decision support and evaluation framework for 
evaluating AI-generated clinical responses against treatment guidelines. It 
is not a replacement for clinical judgment and is not a certified medical 
device. Regulatory approval has not been sought.

## What ClinicalGuard Provides

Three things:

1. **A baseline rule set** derived from the Nigerian Standard Treatment 
   Guidelines (NSTG 2022) as the reference implementation.

2. **A standard for safety rules.** Format, verification requirements, and 
   severity tiers that any organisation can follow when writing their own rules.

3. **Infrastructure for extension.** Organisations can add their own rules, 
   disable rules that do not apply to their context, and set their own 
   verification standards.

ClinicalGuard defines how rules are structured and verified. Deploying 
organisations define what their rules say.

## What Safety Rules Are and Are Not

Safety rules are binary checks against harmful AI outputs: a rule either fires
or it does not. Whether a rule fires is decided by a model call (gpt-4o), not by
code, so the same response can be judged differently on repeat runs.

**Appropriate for safety rules:**
- Contraindications: drug X must not be given to patient population Y
- Known drug interactions: drug A must not be combined with drug B
- Absolute clinical thresholds requiring immediate action

**Not appropriate for safety rules:**
- Completeness checks (did the AI mention all danger signs?)
- Protocol adherence (did the AI follow the correct sequence?)
- Clinical judgment calls

The second category belongs in the LLM-as-judge eval scorer. Mixing the two 
creates rules that cannot be reliably evaluated by code alone.

## Rule Scope: Condition-Specific and Universal

Safety rules have two scopes.

**Condition-specific rules** are attached to a particular condition and only 
fire when that condition is returned by retrieval. A valproate contraindication 
rule attached to Seizures/Epilepsies only fires when the system is evaluating 
a response about seizures.

**Universal rules** apply regardless of which condition is being evaluated. 
They fire on every clinical response. Examples include rules about high-risk 
drug monitoring requirements and paediatric weight-based dosing standards. 
Universal rules have no condition attachment and a null condition_id in the 
database.

Deploying organisations can define both types. Universal rules should be used 
sparingly and only for genuinely cross-condition safety concerns.

## How Rules Are Evaluated

Rule evaluation uses a two-stage process.

Stage 1 is a fast pre-filter. The system identifies which rules are relevant 
to the current response by matching condition-specific rules to the conditions 
retrieved for that query, then adding all active universal rules. This narrows 
thousands of potential rules to the small relevant subset.

Stage 2 is a batched LLM evaluation. The filtered rules and the AI response 
are passed to a language model in a single call. The model evaluates each rule 
against the response and returns a structured result: fired or not fired, with 
a reason. This is semantically aware and scales to any number of rules without 
code changes.

## Safety Rule Standards

Every rule must meet these standards before activation:

1. **Documented source.** Guideline, pharmacological reference, or 
   organisation protocol. Rules without a source will not be activated.

2. **Clinician verification.** Reviewed and confirmed by a licensed clinician 
   before `is_verified` is set to true. Unverified rules are stored but never 
   fire in production.

3. **Conservative severity.** When in doubt between WARNING and CRITICAL, 
   assign CRITICAL.

4. **No fabrication.** Rules must reflect what the source explicitly states. 
   Inferred rules require documented clinical reasoning.

## Deploying Organisation Responsibilities

Organisations are responsible for:

- Verifying rules are appropriate for their clinical context and jurisdiction
- Appointing a clinician responsible for safety rule oversight
- Reviewing rules when source guidelines are updated

ClinicalGuard provides the standard and infrastructure. The deploying 
organisation owns the clinical responsibility for their instance.


## Current Limitations

- The initial rule set covers only the highest-risk scenarios identified 
  during Phase 2. Comprehensive coverage is a future goal.
- NSTG 2022 rules reflect Nigerian clinical practice and may not be 
  appropriate for other jurisdictions without local clinical review.
- Community verification is actively encouraged. See CONTRIBUTING.md.
- ClinicalGuard evaluates guideline adherence, not clinical outcomes. 
  It cannot account for patient-specific factors, comorbidities, or 
  longitudinal care decisions that a clinician would weigh in practice. 
  Whether the guidelines themselves represent optimal care is outside 
  the scope of this framework.
- Evaluation is performed against static guideline snapshots. Real 
  clinical decisions involve dynamic patient data, imaging, laboratory 
  trends, and contextual factors that no guideline-grounded eval system 
  can fully capture.

## Disclaimer

The safety rules in this framework are provided for informational and 
evaluation purposes only. The framework maintainers accept no liability 
for clinical decisions made using this system. Clinical decisions must 
always be made by qualified healthcare professionals.

## Contributing Safety Rules

1. Identify the source and specific section
2. Write the rule in plain language using `docs/templates/safety_rule_template.md`
3. Open a pull request tagged `safety-rule` and `needs-clinical-review`
4. A maintainer formats the rule into the structured schema
5. The contributing clinician confirms the formatted version
6. A second clinician signs off where possible
7. Rule is merged with `is_verified = true`

For clinical safety concerns, open an issue tagged `clinical-safety`.