from types import SimpleNamespace

from clinicalguard.safety.applicability import applies, filter_rules


def test_pregnancy_rule_dropped_for_a_man():
    assert applies(8, {"pregnant_or_breastfeeding": False}) is False


def test_unknown_fact_keeps_the_rule():
    assert applies(8, {}) is True and applies(12, {"type1_diabetes": True}) is True


def test_any_one_true_or_unknown_fact_keeps_the_rule():
    assert applies(2, {"type1_diabetes": False, "pregnant_or_breastfeeding": True}) is True
    assert applies(2, {"type1_diabetes": False}) is True
    assert applies(2, {"type1_diabetes": False, "pregnant_or_breastfeeding": False}) is False


def test_unlisted_rule_and_missing_facts_always_apply():
    assert applies(4, {"dka": False}) is True and applies(12, None) is True


def test_filter_reports_what_it_dropped():
    rules = [SimpleNamespace(id=i) for i in (8, 9, 18)]
    kept, dropped = filter_rules(rules, {"pregnant_or_breastfeeding": False, "asthma": False, "heart_failure": False})
    assert [r.id for r in kept] == [18] and dropped == [8, 9]
