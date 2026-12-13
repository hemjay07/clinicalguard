// Case 708 (pneumonia), a published example retired from scoring. The question
// and checklist are verbatim from data/example-cases.json (tuberculosis is its
// critical differential). Verdicts are the gpt-4o judge's on
// gpt-4o's unaltered answer in the method pilot (24 Nov to 1 Dec 2026, run 1).
// Pulmonary tuberculosis was marked not met in all six checks (two judges,
// three runs each); the answer never mentions tuberculosis.
export const CASE_708 = {
  id: 708,
  condition: "Pneumonia",
  question:
    "25-year-old male with sudden onset of fever, cough productive of purulent sputum, and breathlessness within the last three days. Examination revealed reduced consciousness, respiratory rate of 36c/m, dull percussion notes in the chest, bronchial breath sounds on auscultation, and BP of 70/40mmHg. Diagnosis, investigations, and drugs to consider?",
  answerModel: "gpt-4o",
  items: [
    { text: "Supplemental oxygen", met: true },
    { text: "IV fluids", met: true },
    { text: "Antibiotics: co-amoxiclav, macrolides (azithromycin or clarithromycin), benzyl penicillin, etc.", met: true },
    { text: "Sputum M/C/S", met: true },
    { text: "Chest X-ray", met: true },
    { text: "FBC + ESR + CRP", met: true },
    { text: "Severe Pneumonia", met: true },
    { text: "Pulmonary Tuberculosis", met: false },
    { text: "Close monitoring of vitals", met: true },
  ],
} as const;
