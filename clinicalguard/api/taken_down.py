"""Conditions whose treatment the API holds back, for one of two reasons.

TREATMENT_TAKEN_DOWN: our copy contradicts the book, checked against the page. The
reader is sent to the book. Take a name off once its data has been corrected and
loaded again.

DOSE_MAY_BE_MISPRINTED: our copy matches the book, and the book's own page prints a
dose that looks wrong. The reader is told so, and is not sent there for a dose. Take
a name off once a doctor or pharmacist has settled the dose.

A name goes in one list only. Text that is merely missing is covered by the notice
on the site. The database keeps the rows.

Browsers keep these pages for up to a week. When a name is added to either list after
that list is live, raise CACHE_PREFIX in frontend/src/api/client.ts in the same change.
"""

# Matched on the name, lower case. The loader skips a condition's "_2" data file.
# The PDF on the ministry's site has 27 sheets before the book's page 1.
TREATMENT_TAKEN_DOWN = {
    # Holds the book's treatment for bacterial meningitis (p475), not sepsis (p474).
    "neonatal sepsis": "pages 473 to 474 (500 to 501 in the PDF)",
    # Leaves out the book's emergency surgery (p438).
    "ectopic pregnancy": "pages 438 to 439 (465 to 466 in the PDF)",
}

# The pages are the whole treatment section; the comment gives the page of the dose.
DOSE_MAY_BE_MISPRINTED = {
    "acute coronary syndrome": "pages 2 to 4 (29 to 31 in the PDF)",  # p2
    "amoebiasis": "pages 131 to 132 (158 to 159 in the PDF)",  # p132
    "antiphospholipid syndrome": "pages 318 to 319 (345 to 346 in the PDF)",  # p318, twice
    "bipolar disorders": "pages 278 to 279 (305 to 306 in the PDF)",  # p278
    "carcinoma of the prostate": "pages 181 to 182 (208 to 209 in the PDF)",  # p181, two doses
    # The mouth and jaw section. The skin section (p335) is in the "_2" file.
    "cellulitis": "pages 59 to 60 (86 to 87 in the PDF)",  # p59
    "chronic stable angina (angina pectoris)": "pages 9 to 10 (36 to 37 in the PDF)",  # p9
    "food poisoning": "pages 223 to 224 (250 to 251 in the PDF)",  # p224, two doses
    "ophthalmia neonatorum": "pages 125 to 126 (152 to 153 in the PDF)",  # p125
    "schizophrenia": "pages 284 to 286 (311 to 313 in the PDF)",  # p285
    "seizures/epilepsies": "pages 43 to 45 (70 to 72 in the PDF)",  # p44
    "systemic lupus erythematosus": "page 333 (360 in the PDF)",  # p333
}

# Also from the meningitis section (p475).
INVESTIGATIONS_TAKEN_DOWN = frozenset({"neonatal sepsis"})


def _key(condition_name: str) -> str:
    return condition_name.strip().lower()


def is_taken_down(condition_name: str) -> bool:
    return _key(condition_name) in TREATMENT_TAKEN_DOWN or dose_may_be_misprinted(condition_name)


def dose_may_be_misprinted(condition_name: str) -> bool:
    return _key(condition_name) in DOSE_MAY_BE_MISPRINTED


def investigations_taken_down(condition_name: str) -> bool:
    return _key(condition_name) in INVESTIGATIONS_TAKEN_DOWN


def book_pages(condition_name: str) -> str | None:
    key = _key(condition_name)
    return TREATMENT_TAKEN_DOWN.get(key) or DOSE_MAY_BE_MISPRINTED.get(key)
