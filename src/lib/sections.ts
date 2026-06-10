export const SECTIONS = [
  {
    key: "subjective",
    label: "Subjective",
    placeholder: "Patient history, symptoms, chief complaint…",
  },
  {
    key: "objective",
    label: "Objective",
    placeholder: "Vitals, exam findings, lab results…",
  },
  {
    key: "assessment",
    label: "Assessment",
    placeholder: "Diagnoses, differential, clinical impression…",
  },
  {
    key: "plan",
    label: "Plan",
    placeholder: "Treatment, medications, follow-up…",
  },
] as const;

export type SectionKey = (typeof SECTIONS)[number]["key"];

export const SECTION_KEYS = SECTIONS.map((section) => section.key);

export function sectionLabel(key: SectionKey): string {
  return SECTIONS.find((section) => section.key === key)?.label ?? key;
}
