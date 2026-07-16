// Philadelphia publishes a free-text offense label (`text_general_code`).
// We bucket those into a small set of families so the map can be color-coded
// and filtered in a way that actually means something. Order matters:
// "violent" is checked first so e.g. "Robbery" doesn't fall through to a
// keyword it happens to share with another family.
// `weight` is used by the heatmap to bias hotspots toward serious offenses
// (0 = ignore, 1 = full weight).
export const CATEGORIES = [
  {
    id: "violent",
    label: "Violent",
    color: "#e5533d",
    weight: 1.0,
    match: [
      "homicide",
      "rape",
      "robbery",
      "aggravated assault",
      "other assault",
      "weapon",
    ],
  },
  {
    id: "property",
    label: "Theft & property",
    color: "#e8b84b",
    weight: 0.5,
    match: [
      "theft",
      "burglary",
      "motor vehicle",
      "stolen property",
      "vandalism",
      "criminal mischief",
      "arson",
    ],
  },
  {
    id: "drugs",
    label: "Drugs & alcohol",
    color: "#5fb37a",
    weight: 0.4,
    match: [
      "narcotic",
      "drug",
      "driving under the influence",
      "liquor",
      "drunk",
    ],
  },
  {
    id: "fraud",
    label: "Fraud & financial",
    color: "#c77ddb",
    weight: 0.3,
    match: ["fraud", "forgery", "counterfeit", "embezzle"],
  },
  {
    // Fallback bucket for everything else (disorderly conduct, vagrancy,
    // offenses against family, "all other offenses", etc.)
    id: "other",
    label: "Quality of life & other",
    color: "#45c4d6",
    weight: 0.2,
    match: [],
  },
];

export const CAT_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export function categorize(code) {
  const c = (code || "").toLowerCase();
  for (const cat of CATEGORIES) {
    if (cat.id === "other") continue;
    if (cat.match.some((m) => c.includes(m))) return cat.id;
  }
  return "other";
}
