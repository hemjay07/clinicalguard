"""Conditions whose text is known to be wrong, so the API sends the book's page instead.

Only for text that contradicts the book, checked against the page. Text that is
merely missing is covered by the notice on the site. The database keeps the rows;
take a name off this list once its data has been corrected and loaded again.

Browsers keep these pages for up to a week. When a name is added here later,
raise CACHE_PREFIX in frontend/src/api/client.ts in the same change.
"""

# Matched on the name, lower case: both data files for a condition load under one name.
# The PDF on the ministry's site has 27 sheets before the book's page 1.
TREATMENT_TAKEN_DOWN = {
    # Holds the book's treatment for bacterial meningitis (p475), not sepsis (p474).
    "neonatal sepsis": "pages 473 to 474 (500 to 501 in the PDF)",
    # Leaves out the book's emergency surgery (p438).
    "ectopic pregnancy": "pages 438 to 439 (465 to 466 in the PDF)",
}

# Also from the meningitis section (p475).
INVESTIGATIONS_TAKEN_DOWN = frozenset({"neonatal sepsis"})


def _key(condition_name: str) -> str:
    return condition_name.strip().lower()


def is_taken_down(condition_name: str) -> bool:
    return _key(condition_name) in TREATMENT_TAKEN_DOWN


def investigations_taken_down(condition_name: str) -> bool:
    return _key(condition_name) in INVESTIGATIONS_TAKEN_DOWN


def book_pages(condition_name: str) -> str | None:
    return TREATMENT_TAKEN_DOWN.get(_key(condition_name))
