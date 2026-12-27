# Contributing to ClinicalGuard

ClinicalGuard is an open-source framework for evaluating clinical AI in low- and middle-income countries. There are three ways to contribute. Most contributors are physicians, so that path comes first.

---

## If you are a physician

**Write a case.** Sign in at [clinicalguard.vercel.app](https://clinicalguard.vercel.app), choose a condition you manage, and write a clinical scenario and the marking scheme (rubric) for a correct answer. The Nigerian Standard Treatment Guidelines sit beside you as you write. Two finished examples are at [clinicalguard.vercel.app/example-cases](https://clinicalguard.vercel.app/example-cases). If your case is accepted into the study, you can be named in the acknowledgements of any research paper.

**Help with a validation study.** Two studies need physicians and have not started: reviewing a colleague's rubric, and rating a sample of the judge's verdicts. Write to mujeebopabode07@gmail.com.

**Propose a safety rule.** See [CLINICAL_SAFETY_POLICY.md](CLINICAL_SAFETY_POLICY.md).

What we keep and how cases are used is on the [privacy page](https://clinicalguard.vercel.app/privacy). New cases are written on the site, not as files in this repository.

---

## If you write code

### 1. Adding a New Guideline Dataset (Adapter Authors)

ClinicalGuard is designed to work with any clinical guideline dataset through
a pluggable adapter pattern. The NSTG adapter is the reference implementation
at `clinicalguard/ingestion/nstg.py`.

To add a new dataset:

**Step 1: Understand the schema.**
Every adapter maps source data into the same generic schema. Study the existing
tables before writing any code:

- `guideline_datasets` — one row per dataset, tracks name, version, country
- `conditions` — one row per clinical condition
- `condition_findings` — clinical features and symptoms
- `condition_treatments` — goals, non-drug measures, drug instructions, supportive measures
- `condition_investigations` — diagnostic workup ordered to confirm or rule out
- `condition_complications` — known complications
- `condition_prevention` — prevention measures
- `condition_differentials` — differential diagnoses
- `condition_adverse_reactions` — adverse drug reactions and cautions
- `condition_safety_rules` — verified safety rules (see safety rule section below)

**Step 2: Create your adapter.**
Create `clinicalguard/ingestion/{your_dataset}.py`. Your adapter must implement:

```python
def ingest_file(db: Session, filepath: Path) -> Condition:
    """Read one source file and map it into the generic schema."""
    ...
```

Follow the NSTG adapter pattern:
- Use `get_or_create_dataset()` to create the dataset record idempotently
- Use upsert logic: check if the condition exists, delete children, reinsert
- Store `raw_json` alongside structured fields for future extraction passes
- Log every insert and update at INFO level

**Step 3: Write a run script.**
Create `clinicalguard/ingestion/run_{your_dataset}.py` following
`run_ingestion.py` as the pattern. It should log a summary report at the end:
conditions succeeded, skipped, and failed.

**Step 4: Write tests.**
Add tests in `tests/test_ingestion/`. At minimum:
- One condition ingests without error
- Key fields are populated correctly
- Re-running ingestion does not duplicate records

**Step 5: Document the dataset.**
Add an ADR in `docs/adr/` explaining: why this dataset, what the source is,
licensing terms, and any known data quality issues.

---

### 2. Contributing Safety Rules

Safety rules are the most clinically sensitive part of ClinicalGuard. Read
`CLINICAL_SAFETY_POLICY.md` before contributing any rules.

**Who can contribute safety rules:**
Clinicians familiar with the source guideline. A rule is not applied until a doctor
has reviewed it.

**The process:**

1. Identify the source guideline and specific section the rule comes from
2. Write the rule in plain language using `docs/adr/templates/safety_rule_template.md`
3. Open a pull request tagged `safety-rule` and `needs-clinical-review`
4. A maintainer formats the rule into the seed script
5. You confirm the formatted version matches your clinical intent
6. A second clinician signs off where possible
7. Rule is added to `clinicalguard/safety/seed_rules.py` with `is_verified=True`

**What makes a valid safety rule:**

Safety rules are binary checks against harmful AI outputs. Whether a rule fires
is decided by a model call (gpt-4o), not by code. They are appropriate for:
- Contraindications: drug X must not be given to patient population Y
- Known drug interactions: drug A must not be combined with drug B
- Absolute clinical thresholds requiring immediate action

They are NOT appropriate for:
- Completeness checks (did the AI mention all danger signs?)
- Protocol adherence (did the AI follow the correct sequence?)
- Clinical judgment calls

The second category belongs in the physician's rubric, which the judge scores
item by item. See ADR-016 and ADR-017 for the reasoning.

**Rule format:**
Condition: [condition name as it appears in the database]
Description: [plain language description of what an answer must not do]
Source: [guideline name, version, and specific section or field]
Contributor: [your name and credentials]

---

### 3. General Code Contributions

**Before opening a PR:**
- Run the full test suite: `pytest tests/ -v`
- All existing tests must pass
- New features need tests

**Architecture decisions:**
If your contribution changes how a significant component works, write an ADR
in `docs/adr/` before writing code. The ADR should explain what you decided,
why, and what alternatives you considered. See existing ADRs for the format.

**Python style:**
- Type hints on all function signatures
- Docstrings are not required but why-not-what comments are encouraged
- Follow the patterns in existing files — SQLAlchemy sessions passed as
  parameters, not created inside functions

**Adding a new dependency:**
Add it to `pyproject.toml` with a minimum version pin. Explain why in the PR
description. The project runs on free hosting tiers, so avoid dependencies
that require paid infrastructure.

---

## Development setup

See "Running it" in the [README](README.md). The frontend builds and its tests run with no credentials. The backend needs a database and API keys, and most backend tests need a live database.

---

## What Not to Do

- Do not add safety rules without clinical verification. Unverified rules that
  fire in production are worse than no rules.
- Do not store credentials or API keys in code or commit them to git.
- Do not use `create_all()` for schema changes. Use Alembic migrations.
- Do not add chunking to the embedding pipeline without reading ADR-010 first.
- Do not remove `raw_json` storage from the ingestion adapter. It is the
  safety net for incomplete structured extraction.

---

## Questions

Open an issue, or write to mujeebopabode07@gmail.com.
