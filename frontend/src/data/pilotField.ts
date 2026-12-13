// Every checklist line in the method pilot checked against every unaltered answer (gpt-4o judge, run 1),
// as counts only: lines per answer for each of 16 cases, in a fixed shuffled order with no case ids.
// The one pattern shipped is case 708's (published): 1 = found in gpt-4o's answer, 0 = not found.
// Answer order per case: gpt-4o, gpt-4o-mini, claude-sonnet-5.
export const FIELD_CASES: { n: [number, number, number]; is708: boolean }[] = [{"n": [11, 11, 11], "is708": false}, {"n": [8, 8, 8], "is708": false}, {"n": [40, 38, 38], "is708": false}, {"n": [8, 8, 8], "is708": false}, {"n": [29, 28, 31], "is708": false}, {"n": [9, 9, 9], "is708": true}, {"n": [14, 14, 14], "is708": false}, {"n": [31, 31, 31], "is708": false}, {"n": [28, 28, 28], "is708": false}, {"n": [29, 29, 29], "is708": false}, {"n": [13, 13, 13], "is708": false}, {"n": [36, 35, 35], "is708": false}, {"n": [47, 46, 52], "is708": false}, {"n": [30, 29, 30], "is708": false}, {"n": [26, 26, 28], "is708": false}, {"n": [11, 11, 11], "is708": false}];
export const CASE708_PATTERN = "111111101";
export const FIELD_TOTAL = 1110;
