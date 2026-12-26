# ADR-036: The ask and the call-for-help question are required

**Status:** Accepted
**Date:** 2026-12-26

## Context

- "How far the answer should go" (`query_scope`) was optional and no code read it.
  In two pilot cases it was the only place the doctor said what they were asking.
  Asked again with it, three Claude models went from 67 to 76 out of 100 (two
  cases, Claude marking Claude, longer answers: a hint, not proof).
- "Escalation triggers" was empty in all seven of the latest doctor-written cases.
- The item scorer read `required_escalation_triggers`, the key of the April
  reference cases. Authored cases store `escalation_triggers`, so 36 lines in six
  pilot cases were never marked.

## Decision

- "What are you asking?" is its own step after the scenario and is required. It is
  stored as `ask` and sent to the AI after the scenario (`question_for`). The judge
  sees the same text.
- "When would you call for help?" is its own step and needs a list or a
  "Not needed for this patient" tick (`escalation_none_declared`).
- Its lines are marked, as should-do items.

## Cases already saved

They have neither key, so the AI is asked the same words and the same lines are
marked as before. Saving an old case again needs both answers and moves it to the
new behaviour. No migration: both keys live in `expected_response`.
