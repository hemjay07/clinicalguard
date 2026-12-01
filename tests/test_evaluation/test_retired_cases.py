from types import SimpleNamespace

from clinicalguard.evaluation.run_pilot import RETIRED_CASE_IDS, drop_retired


def _cases(*ids):
    return [SimpleNamespace(id=i) for i in ids]


def test_published_example_cases_are_left_out_of_scoring():
    kept = drop_retired(_cases(11, 139, 561, 708))
    assert [c.id for c in kept] == [11, 561]


def test_flag_brings_retired_cases_back():
    kept = drop_retired(_cases(11, 139, 708), include_retired=True)
    assert [c.id for c in kept] == [11, 139, 708]


def test_the_two_published_examples_are_listed():
    assert {139, 708} <= RETIRED_CASE_IDS
