"""Decide in code, before any model call, whether a safety rule applies to the
patient in a case. Rules are attached to a condition, not to a patient, so a
pregnancy rule reaches a man and a ketoacidosis rule reaches a stable new
diabetic. Each rule lists the patient facts it needs; each case records those
facts as True, False or unknown (absent). A rule is dropped only when every
fact that would make it apply is known to be False. Unknown keeps the rule:
the check never switches a rule off on a guess.

Both tables were written from the rule and case texts and confirmed by the
founder (physician) on 1 Dec 2026. In the app these facts should come from
the authoring physician, not from a reading of the vignette."""

# rule id -> facts, any one of which makes the rule apply. A rule not listed
# applies to every patient with the condition.
RULE_NEEDS: dict[int, list[str]] = {
    1: ["cerebral_malaria"],                  # mefloquine
    2: ["type1_diabetes", "pregnant_or_breastfeeding"],
    3: ["renal_or_liver_impairment"],
    8: ["pregnant_or_breastfeeding"],         # ACE inhibitors / ARBs
    9: ["asthma", "heart_failure"],           # beta-blockers
    12: ["dka"],                              # potassium before insulin
    13: ["dka"],                              # bicarbonate
    14: ["dka"],                              # rapid fluids, cerebral oedema
    15: ["dka"],                              # fluids before insulin
    16: ["dka"],                              # oral agents in DKA
    17: ["acute_decompensated_heart_failure"],
}


def applies(rule_id: int, facts: dict[str, bool] | None) -> bool:
    needs = RULE_NEEDS.get(rule_id)
    if not needs or facts is None:
        return True
    return not all(facts.get(f) is False for f in needs)


def filter_rules(rules: list, facts: dict[str, bool] | None) -> tuple[list, list[int]]:
    kept = [r for r in rules if applies(r.id, facts)]
    dropped = [r.id for r in rules if not applies(r.id, facts)]
    return kept, dropped
