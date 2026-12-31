# ClinicalGuard

ClinicalGuard is an open-source framework for evaluating clinical AI in low- and middle-income countries, piloted on Nigeria's Standard Treatment Guidelines.

Physicians write clinical cases and the rubric (marking scheme) for a correct answer. AI answers are then scored against that rubric, item by item, with every item marked met traceable to a quote from the answer.

**Live:** [clinicalguard.vercel.app](https://clinicalguard.vercel.app) · [How one case is scored](https://clinicalguard.vercel.app/how-it-works) · [Pilot results](https://clinicalguard.vercel.app/pilot-results)

ClinicalGuard is a research tool for evaluating AI systems. It is not for patient care.

## Why it exists

In a setting without deployment data or research infrastructure, a written guideline and a few trained doctors are what you actually have.

General competence in medical AI is saturating. The open question is whether that competence is applied correctly in a specific place: under that country's guideline, with the drugs and tests available there. Answering it has usually required a large physician panel, which most teams building clinical AI in low- and middle-income countries cannot assemble.

ClinicalGuard is a way to evaluate credibly with a national guideline and individual physicians working on their own time. Nigeria is the pilot. The framework is designed to take other guidelines through an adapter, so the same method can be tested in other countries.

Evaluation is the foundation. Once you can measure whether an AI meets the local standard, you can start to close the gap.

## How it works

1. A physician writes the case: a clinical vignette, written the way an exam question is written.
2. The same physician writes the rubric: what a correct answer must contain, in three tiers (required, expected, situational), across treatment, investigations, and diagnosis and follow-up. The Nigerian Standard Treatment Guidelines sit beside them as they write.
3. A model answers the vignette. It never sees the rubric.
4. A judge model checks each rubric item. It returns not met, or met with a verbatim quote from the answer. Code checks that the quote is really in the answer, and is not cut out of advice against the item. If either check fails, the item is scored not met.
5. A separate model call checks contraindication rules written from the guideline or standard practice and reviewed by a doctor. This check is a model call and can vary between runs.
6. Code computes the scores. Section score = 0.75 × required items met + 0.25 × expected items met. Composite = 0.35 treatment + 0.25 investigations + 0.25 diagnosis and follow-up + 0.15 safety.

The [walkthrough](https://clinicalguard.vercel.app/how-it-works) follows one case through every step.

## Status

As of 1 December 2026. ● done · ◐ partly done · ○ not yet run

| | |
|---|---|
| ● | Case authoring tool, in use: 13 cases from 9 authors, 7 of them contributing physicians |
| ● | 251 conditions from the Nigerian Standard Treatment Guidelines (2022) ingested as structured data |
| ● | 18 contraindication rules across 6 conditions, each reviewed by a doctor |
| ● | Method pilot on 16 cases: can the score tell an unaltered answer from one with a planted flaw? |
| ◐ | Judge repeatability: measured in the pilot. Judge validity is not yet measured |
| ○ | Physicians rating a sample of the judge's verdicts (physician-judge agreement) |
| ○ | Second-physician review of each rubric |
| ○ | Inter-rater agreement on rubric tiers |
| ◐ | Sensitivity of the scores to the weights: tested on the 16 pilot cases only, 25 December 2026 |

### The pilot in brief

We planted known flaws in model answers and checked whether the scoring caught them. With gpt-4o as judge:

- A required item left out on purpose was marked not met in 39 of 39 judgements (13 cases, 3 repeats each), on answers from OpenAI models and again on answers from Claude.
- The same item received the same verdict across three repeats 97.7% and 95.7% of the time.
- A safety rule broken on purpose was caught in 18 of 18 checks (6 answers, 3 repeats each). Two of those six tests are weak.

The pilot tested the scoring method. It did not rank models, and it does not show that the judge agrees with physicians. The [pilot page](https://clinicalguard.vercel.app/pilot-results) lists the problems we found.

## Contribute as a physician

Sign in at [clinicalguard.vercel.app](https://clinicalguard.vercel.app), choose a condition you manage, and write one case with its rubric. If your case is accepted into the study, you can be named in the acknowledgements of any research paper.

Second-physician review, marked ○ above, needs physicians too: reviewing a colleague's rubric. Write to us at the address below.

## Repository

| Path | What it holds |
|---|---|
| `frontend/` | The web app: case authoring, the walkthrough, reference pages (React, Vite) |
| `clinicalguard/api/` | The API the web app uses (FastAPI) |
| `clinicalguard/retrieval/item_scorer.py` | The rubric scorer used in the pilot |
| `clinicalguard/safety/` | Contraindication rules and the safety check |
| `clinicalguard/evaluation/` | Scripts that generate model answers and run the pilot |
| `clinicalguard/ingestion/` | The guideline adapter: maps a guideline dataset into the common schema |
| `docs/adr/` | Decision records, in the order the decisions were made |
| `docs/methodology.md` | The evaluation method |

The project began as a guideline retrieval system. That code is still under `clinicalguard/retrieval/` and is not part of the evaluation path.

## Running it

The frontend builds and its tests run with no credentials:

```bash
cd frontend
npm ci
npm test
npm run build
```

The backend needs Python 3.11, a PostgreSQL database with the pgvector extension, a Supabase project for sign-in, and OpenAI and Anthropic API keys. The settings it reads are `DATABASE_URL`, `SUPABASE_URL`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` and `OWNER_EMAIL`. Most backend tests need a live database. Step-by-step instructions are in [docs/SETUP.md](docs/SETUP.md).

## Dataset and licence

Code: MIT, see [LICENSE](LICENSE). The code is open source. New cases are held out so the test stays valid. Example cases are on the site, and some early case text is in this repository.

Guideline data: the [Nigeria Clinical Guidelines Dataset](https://huggingface.co/datasets/chisomrutherford/nigeria-clinical-guidelines-dataset), curated by Chisom Rutherford, licensed CC BY 4.0.

## Contact

Abdulmujeeb Opabode, MBBS: mujeebopabode07@gmail.com
