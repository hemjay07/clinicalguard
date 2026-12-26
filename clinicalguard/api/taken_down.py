"""Conditions whose treatment text is known to be wrong, so the API does not send it.

Only for text that contradicts the book, checked against the page. Text that is
merely missing is covered by the notice on the site. The database keeps the rows;
take a name off this list once its data has been corrected and loaded again.
"""

# Matched on the name, lower case: both data files for a condition load under one name.
TREATMENT_TAKEN_DOWN = frozenset({
    # Holds the book's treatment for bacterial meningitis (p475), not sepsis (p474).
    "neonatal sepsis",
})


def is_taken_down(condition_name: str) -> bool:
    return condition_name.strip().lower() in TREATMENT_TAKEN_DOWN
