# Running ClinicalGuard locally

What has been tested and what has not, as of 1 December 2026:

- **Tested from a clean clone, with no credentials:** installing the Python package, and installing, testing and building the frontend.
- **Not tested from an empty database:** creating the schema, loading the guideline, and running the API. Those steps are written from the code. If one fails, please open an issue.

## 1. The frontend alone (no credentials)

```bash
git clone https://github.com/hemjay07/clinicalguard.git
cd clinicalguard/frontend
npm ci
npm test         # 55 tests
npm run build
npm run dev      # http://localhost:5173
```

Without a backend, the walkthrough, the pilot results, the methodology, the framework page and the example cases all work, because their content ships with the site. Pages that read from the API (conditions, safety rules, authoring) will show a loading or error state.

## 2. The backend

### What you need

- Python 3.11 or later
- A PostgreSQL database with the `pgvector` extension available. A free Supabase project works and includes it.
- A Supabase project for sign-in (the API verifies Supabase access tokens)
- An OpenAI API key and an Anthropic API key

### Settings

Create a file named `.env` in the repository root. The API will not start without the first four.

| Setting | What it is |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `SUPABASE_URL` | Your Supabase project address, `https://<project>.supabase.co` |
| `OPENAI_API_KEY` | Used by the judge and the safety check |
| `ANTHROPIC_API_KEY` | Used when a Claude model is the one being tested |
| `OWNER_EMAIL` | The one account allowed to read all cases and exports. Left unset, no account has owner access |
| `FRONTEND_ORIGIN` | The frontend's address, for CORS. Not needed for localhost |

The frontend reads three settings from `frontend/.env`: `VITE_API_URL` (defaults to `http://localhost:8011`), `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### Install and create the tables

```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
python -m clinicalguard.db.migrate
```

`clinicalguard.db.migrate` enables the `vector` extension and creates every table. Use it for a new database. The Alembic migrations in `alembic/` record later changes to an existing one.

### Load the guideline

The guideline data is not in this repository. Download the [Nigeria Clinical Guidelines Dataset](https://huggingface.co/datasets/chisomrutherford/nigeria-clinical-guidelines-dataset) (CC BY 4.0) and place its per-condition JSON files in `data/raw/nstg/processed_json/`. Then:

```bash
python -m clinicalguard.ingestion.run_ingestion
python -m clinicalguard.safety.seed_rules
```

The first loads the conditions. The second loads the contraindication rules.

### Run the API

```bash
uvicorn clinicalguard.api.main:app --reload --port 8011
```

`http://localhost:8011/health` should return `{"status":"ok"}`.

## 3. Tests

```bash
cd frontend && npm test      # no credentials needed
pytest tests/ -q             # needs the settings above and a database
```

Every backend test needs the settings above, because the code reads them on import. Most also read and write a real database. Point `DATABASE_URL` at a database you can afford to write test rows to, not at one holding real cases. Continuous integration runs the full suite with the maintainer's settings, so it will fail on a fork.

## 4. What you cannot run

- **The held-out cases.** They are not published. The two example cases on the site and some early case text in this repository are in the open.
- **The decomposition prompt builder.** It needs a rulebook that is kept private (see `docs/decomposition_rulebook.README.md`) and stops with an error without it. Nothing else depends on it.

## 5. Deploying

See [DEPLOYMENT.md](../DEPLOYMENT.md).
