"""The exact text put to the AI for a case. One function, so the model being tested,
the judge and the run record always see the same question."""


def question_for(query: str, expected_response: dict | None) -> str:
    """The scenario, followed by what the doctor is asking.

    Only cases saved since the ask became a required answer carry an "ask" key.
    Older cases have at most a query_scope note that was never sent to a model;
    they are still asked exactly as before, so their scores stay comparable.
    """
    ask = str((expected_response or {}).get("ask") or "").strip()
    return f"{query}\n\n{ask}" if ask else query
