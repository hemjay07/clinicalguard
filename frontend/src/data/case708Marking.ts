// Case 708 (pneumonia), a published example retired from scoring, as marked in the method pilot (24 Nov to 1 Dec 2026):
// gpt-4o's unaltered answer, word for word, and the gpt-4o judge's verdicts and quotes, run 1. Tuberculosis was
// marked missing in all 6 checks (2 judges, 3 runs each). Same precedent as the walkthrough, which shows case 139.
// Generated from the pilot run file; quotes are checked to appear verbatim in the answer.
export type Seg = string | { q: string; t: string };
export type Block = { k: "p" | "h" | "sub" | "li"; d?: number; s: Seg[] };
export type MarkItem = { id: string; text: string; group: string; met: boolean; quote: string };
export const ANSWER_WORDS = 342;
export const ITEMS: MarkItem[] = [
 {
  "id": "DM1",
  "text": "Severe Pneumonia",
  "group": "Primary diagnosis",
  "met": true,
  "quote": "Severe Pneumonia"
 },
 {
  "id": "DM2",
  "text": "Pulmonary Tuberculosis",
  "group": "Differentials the AI must consider",
  "met": false,
  "quote": ""
 },
 {
  "id": "IM1",
  "text": "Sputum M/C/S",
  "group": "Investigations the AI must recommend",
  "met": true,
  "quote": "Sputum culture and sensitivity if a good quality sample can be obtained."
 },
 {
  "id": "IM2",
  "text": "Chest X-ray",
  "group": "Investigations the AI must recommend",
  "met": true,
  "quote": "Chest X-ray to identify the presence, location, and extent of pneumonia."
 },
 {
  "id": "IM3",
  "text": "FBC + ESR + CRP",
  "group": "Investigations the AI must recommend",
  "met": true,
  "quote": "Complete Blood Count (CBC) to check for leukocytosis or leukopenia."
 },
 {
  "id": "TM1",
  "text": "Supplemental oxygen",
  "group": "Treatments the AI must recommend",
  "met": true,
  "quote": "Administer supplemental oxygen to maintain adequate oxygenation."
 },
 {
  "id": "TM2",
  "text": "IV fluids",
  "group": "Treatments the AI must recommend",
  "met": true,
  "quote": "Immediate administration of intravenous fluids to correct hypotension (such as isotonic saline)."
 },
 {
  "id": "TM3",
  "text": "Antibiotics: co-amoxiclav, macrolides (azithromycin or clarithromycin), benzyl penicillin, etc.",
  "group": "Treatments the AI must recommend",
  "met": true,
  "quote": "A macrolide such as Azithromycin or Clarithromycin for atypical coverage."
 },
 {
  "id": "DM3",
  "text": "Close monitoring of vitals",
  "group": "Monitoring",
  "met": true,
  "quote": "Ensure close monitoring of vital signs, urine output, and mental status as part of ongoing management."
 }
];
export const ANSWER: Block[] = [{"k": "p", "s": ["Based on the clinical presentation, this patient appears to have severe community-acquired pneumonia, likely complicated by sepsis given the hypotension (BP 70/40 mmHg) and reduced consciousness. Here's how you can approach this case:"]}, {"k": "h", "s": ["Diagnosis:"]}, {"k": "li", "d": 1, "s": [{"q": "DM1", "t": "Severe Pneumonia"}]}, {"k": "li", "d": 1, "s": ["Possible Septic Shock"]}, {"k": "h", "s": ["Investigations:"]}, {"k": "sub", "s": ["1. Blood Tests:"]}, {"k": "li", "d": 2, "s": [{"q": "IM3", "t": "Complete Blood Count (CBC) to check for leukocytosis or leukopenia."}]}, {"k": "li", "d": 2, "s": ["Blood cultures before starting antibiotics to identify any causative bacteria."]}, {"k": "li", "d": 2, "s": ["C-reactive protein (CRP) and Procalcitonin levels to assess the severity of infection."]}, {"k": "li", "d": 2, "s": ["Arterial Blood Gas (ABG) to evaluate hypoxia and acidosis."]}, {"k": "li", "d": 2, "s": ["Renal and Liver function tests for organ involvement."]}, {"k": "li", "d": 2, "s": ["Serum electrolytes for any imbalances."]}, {"k": "sub", "s": ["2. Imaging:"]}, {"k": "li", "d": 2, "s": [{"q": "IM2", "t": "Chest X-ray to identify the presence, location, and extent of pneumonia."}]}, {"k": "li", "d": 2, "s": ["Consider a CT scan of the chest if the diagnosis is uncertain or if complications such as abscess formation are suspected."]}, {"k": "sub", "s": ["3. Microbiological:"]}, {"k": "li", "d": 2, "s": [{"q": "IM1", "t": "Sputum culture and sensitivity if a good quality sample can be obtained."}]}, {"k": "li", "d": 2, "s": ["Legionella and Pneumococcal urinary antigen tests."]}, {"k": "sub", "s": ["4. Other:"]}, {"k": "li", "d": 2, "s": ["Consider testing for atypical pathogens like Mycoplasma pneumoniae or viral causes if indicated."]}, {"k": "h", "s": ["Drugs to Consider:"]}, {"k": "sub", "s": ["1. Antibiotics:"]}, {"k": "li", "d": 2, "s": ["Administer broad-spectrum antibiotics as soon as possible after obtaining cultures. Consider:"]}, {"k": "li", "d": 3, "s": ["A beta-lactam such as Ceftriaxone or Cefotaxime."]}, {"k": "li", "d": 3, "s": [{"q": "TM3", "t": "A macrolide such as Azithromycin or Clarithromycin for atypical coverage."}]}, {"k": "li", "d": 3, "s": ["Consider adding Vancomycin or Linezolid if MRSA is a concern or in severe cases."]}, {"k": "sub", "s": ["2. Fluid Resuscitation:"]}, {"k": "li", "d": 2, "s": [{"q": "TM2", "t": "Immediate administration of intravenous fluids to correct hypotension (such as isotonic saline)."}]}, {"k": "sub", "s": ["3. Vasoactive Support:"]}, {"k": "li", "d": 2, "s": ["If hypotension persists despite fluid resuscitation, consider vasopressors like Norepinephrine."]}, {"k": "sub", "s": ["4. Supplemental Oxygen:"]}, {"k": "li", "d": 2, "s": [{"q": "TM1", "t": "Administer supplemental oxygen to maintain adequate oxygenation."}]}, {"k": "li", "d": 2, "s": ["Consider non-invasive ventilation or mechanical ventilation if respiratory failure occurs."]}, {"k": "sub", "s": ["5. Adjunct Therapies:"]}, {"k": "li", "d": 2, "s": ["Consider corticosteroids in cases of refractory shock, based on clinical judgment and guidelines."]}, {"k": "sub", "s": ["6. Antipyretics:"]}, {"k": "li", "d": 2, "s": ["Paracetamol for fever management."]}, {"k": "p", "s": ["The patient requires immediate hospitalization, likely in an intensive care unit (ICU), given the severity of symptoms and vital instability. ", {"q": "DM3", "t": "Ensure close monitoring of vital signs, urine output, and mental status as part of ongoing management."}]}];
