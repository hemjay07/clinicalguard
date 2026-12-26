"""Fills the throwaway test database with the few rows the tests look for:
251 conditions, with Abortion at id 1 and Malaria at id 149. The rest are
placeholders. Run once, after clinicalguard.db.migrate, on an empty database."""

from pathlib import Path

from clinicalguard.db.models import Condition, ConditionFinding, ConditionSafetyRule
from clinicalguard.db.session import SessionLocal
from clinicalguard.ingestion.nstg import ingest_file
from tests.conftest import require_local_database

MALARIA_ID = 149


def main() -> None:
    require_local_database()
    with SessionLocal() as db:
        abortion = ingest_file(db, Path("tests/fixtures/ABORTION.json"))
        db.add_all(
            Condition(
                id=i,
                dataset_id=abortion.dataset_id,
                name="Malaria" if i == MALARIA_ID else f"Placeholder {i}",
                raw_json="{}",
            )
            for i in range(2, 252)
        )
        db.flush()
        db.add(
            ConditionFinding(
                condition_id=MALARIA_ID,
                finding_text="Placeholder finding",
                finding_type="symptom",
                subtype="Severe (Complicated) malaria",
            )
        )
        # Unverified, so no test reaches the AI safety check through it.
        db.add(ConditionSafetyRule(condition_id=1, description="Placeholder rule"))
        db.commit()


if __name__ == "__main__":
    main()
