// The blood tests and panels that get their own page (/tests/<slug>, /panels/<slug>): the ones people search for that
// Junction orders at both Quest and Labcorp. Tests are those search_tests finds as one test at both labs (LDL-C and
// eGFR come only inside panels, SHBG, TPO antibodies and total T3 only at Quest): `query` is what apps/bloodwork's
// scripts/sync-tests.ts searches with (the Worker's own searchTests), and `version` names the match it keeps, the test
// one of whose versions is called that. Panels are the common ones each lab runs under its own codes, whose results
// differ by a few, so search_tests doesn't group them: `codes` names each lab's version. Each entry is in the hubs
// (/tests/<hub>) a lab catalog would file it under, or none. Pure data, so pages.ts (and through it the Worker) can
// import it; the prices and catalog facts are in catalog.json, which that script writes.

export type Hub = "heart" | "thyroid" | "metabolic" | "hormones"

// The hubs' pages are /tests/<slug>, so no test's slug is a hub's; `name` is what goes before "blood tests".
export const HUBS: ReadonlyArray<{ readonly slug: Hub; readonly name: string }> = [
  { slug: "heart", name: "Heart" },
  { slug: "thyroid", name: "Thyroid" },
  { slug: "metabolic", name: "Metabolic" },
  { slug: "hormones", name: "Hormone" }
]

type Common = {
  readonly slug: string
  // How people search it, in a sentence ("an ApoB test", "a lipid panel").
  readonly name: string
  // The article before `name` where it isn't "an" before a vowel and "a" otherwise ("an LH test", "a uric acid test").
  readonly article?: "a" | "an"
  // The full name, where it differs; an abbreviated name ("CMP") is spelled out once, in the description.
  readonly fullName?: string
  // What the person says to their agent.
  readonly ask: string
  // MedlinePlus's page on what it measures, where it has one.
  readonly medlineplus?: string
  readonly hubs: ReadonlyArray<Hub>
}

export type TestEntry = Common & { readonly query: string; readonly version: string }

export type PanelEntry = Common & { readonly codes: { readonly quest: string; readonly labcorp: string } }

const MEDLINEPLUS = "https://medlineplus.gov/lab-tests"

export const TESTS: ReadonlyArray<TestEntry> = [
  {
    slug: "apob",
    name: "ApoB",
    fullName: "Apolipoprotein B",
    query: "ApoB",
    version: "Apolipoprotein B",
    ask: "test my ApoB",
    hubs: ["heart"]
  },
  {
    slug: "lpa",
    name: "Lp(a)",
    fullName: "Lipoprotein(a)",
    article: "an",
    query: "Lp(a)",
    version: "Lipoprotein (a)",
    ask: "test my Lp(a)",
    hubs: ["heart"]
  },
  {
    slug: "hba1c",
    name: "HbA1c",
    fullName: "Hemoglobin A1c",
    article: "an",
    query: "HbA1c",
    version: "Hemoglobin A1c",
    ask: "test my HbA1c",
    medlineplus: `${MEDLINEPLUS}/hemoglobin-a1c-hba1c-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "fasting-insulin",
    name: "fasting insulin",
    fullName: "Insulin",
    query: "fasting insulin",
    version: "Insulin",
    ask: "test my fasting insulin",
    medlineplus: `${MEDLINEPLUS}/insulin-in-blood-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "ferritin",
    name: "ferritin",
    query: "ferritin",
    version: "Ferritin",
    ask: "test my ferritin",
    medlineplus: `${MEDLINEPLUS}/ferritin-blood-test/`,
    hubs: []
  },
  {
    slug: "testosterone",
    name: "testosterone",
    query: "testosterone",
    version: "Testosterone",
    ask: "test my testosterone",
    medlineplus: `${MEDLINEPLUS}/testosterone-levels-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "tsh",
    name: "TSH",
    fullName: "Thyroid-stimulating hormone",
    query: "TSH",
    version: "TSH",
    ask: "test my TSH",
    medlineplus: `${MEDLINEPLUS}/tsh-thyroid-stimulating-hormone-test/`,
    hubs: ["thyroid"]
  },
  {
    slug: "cortisol",
    name: "cortisol",
    query: "cortisol",
    version: "Cortisol",
    ask: "test my cortisol",
    medlineplus: `${MEDLINEPLUS}/cortisol-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "vitamin-d",
    name: "vitamin D",
    fullName: "25-hydroxyvitamin D",
    query: "vitamin D",
    version: "Vitamin D, 25-Hydroxy",
    ask: "test my vitamin D",
    medlineplus: `${MEDLINEPLUS}/vitamin-d-test/`,
    hubs: []
  },
  {
    slug: "vitamin-b12",
    name: "vitamin B12",
    query: "vitamin B12",
    version: "Vitamin B12",
    ask: "test my vitamin B12",
    medlineplus: `${MEDLINEPLUS}/vitamin-b-test/`,
    hubs: []
  },
  {
    slug: "magnesium",
    name: "magnesium",
    query: "magnesium",
    version: "Magnesium",
    ask: "test my magnesium",
    medlineplus: `${MEDLINEPLUS}/magnesium-blood-test/`,
    hubs: []
  },
  {
    slug: "homocysteine",
    name: "homocysteine",
    query: "homocysteine",
    version: "Homocysteine",
    ask: "test my homocysteine",
    medlineplus: `${MEDLINEPLUS}/homocysteine-test/`,
    hubs: ["heart"]
  },
  {
    slug: "psa",
    name: "PSA",
    fullName: "Prostate-specific antigen",
    query: "PSA",
    version: "PSA, Total",
    ask: "test my PSA",
    medlineplus: `${MEDLINEPLUS}/prostate-specific-antigen-psa-test/`,
    hubs: []
  },
  {
    slug: "glucose",
    name: "glucose",
    query: "glucose",
    version: "Glucose",
    ask: "test my fasting glucose",
    medlineplus: `${MEDLINEPLUS}/blood-glucose-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "hs-crp",
    name: "hs-CRP",
    article: "an",
    fullName: "High-sensitivity C-reactive protein",
    query: "CRP",
    version: "hs-CRP",
    ask: "test my hs-CRP",
    medlineplus: `${MEDLINEPLUS}/c-reactive-protein-crp-test/`,
    hubs: ["heart"]
  },
  {
    slug: "c-peptide",
    name: "C-peptide",
    query: "C-peptide",
    version: "C-Peptide",
    ask: "test my C-peptide",
    medlineplus: `${MEDLINEPLUS}/c-peptide-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "alt",
    name: "ALT",
    fullName: "Alanine aminotransferase",
    query: "ALT",
    version: "ALT (SGPT)",
    ask: "test my ALT",
    medlineplus: `${MEDLINEPLUS}/alt-blood-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "ast",
    name: "AST",
    fullName: "Aspartate aminotransferase",
    query: "AST",
    version: "AST (SGOT)",
    ask: "test my AST",
    medlineplus: `${MEDLINEPLUS}/ast-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "ggt",
    name: "GGT",
    fullName: "Gamma-glutamyl transferase",
    query: "GGT",
    version: "GGT",
    ask: "test my GGT",
    medlineplus: `${MEDLINEPLUS}/gamma-glutamyl-transferase-ggt-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "uric-acid",
    name: "uric acid",
    article: "a",
    query: "uric acid",
    version: "Uric Acid",
    ask: "test my uric acid",
    medlineplus: `${MEDLINEPLUS}/uric-acid-test/`,
    hubs: ["metabolic"]
  },
  {
    slug: "free-t4",
    name: "free T4",
    fullName: "Free thyroxine",
    query: "free T4",
    version: "T4 Free (FT4)",
    ask: "test my free T4",
    medlineplus: `${MEDLINEPLUS}/thyroxine-t4-test/`,
    hubs: ["thyroid"]
  },
  {
    slug: "free-t3",
    name: "free T3",
    fullName: "Free triiodothyronine",
    query: "free T3",
    version: "T3, Free",
    ask: "test my free T3",
    medlineplus: `${MEDLINEPLUS}/triiodothyronine-t3-tests/`,
    hubs: ["thyroid"]
  },
  {
    slug: "reverse-t3",
    name: "reverse T3",
    fullName: "Reverse triiodothyronine",
    query: "reverse T3",
    version: "Reverse T3, Serum",
    ask: "test my reverse T3",
    hubs: ["thyroid"]
  },
  {
    slug: "amh",
    name: "AMH",
    fullName: "Anti-Müllerian hormone",
    query: "AMH",
    version: "Anti-Mullerian Hormone (AMH)",
    ask: "test my AMH",
    medlineplus: `${MEDLINEPLUS}/anti-mullerian-hormone-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "estradiol",
    name: "estradiol",
    query: "estradiol",
    version: "Estradiol",
    ask: "test my estradiol",
    medlineplus: `${MEDLINEPLUS}/estrogen-levels-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "progesterone",
    name: "progesterone",
    query: "progesterone",
    version: "Progesterone",
    ask: "test my progesterone",
    medlineplus: `${MEDLINEPLUS}/progesterone-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "free-testosterone",
    name: "free testosterone",
    query: "free testosterone",
    version: "Testosterone, Free",
    ask: "test my free testosterone",
    medlineplus: `${MEDLINEPLUS}/testosterone-levels-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "dhea-s",
    name: "DHEA-S",
    fullName: "DHEA sulfate",
    query: "DHEA-S",
    version: "DHEA-Sulfate",
    ask: "test my DHEA-S",
    medlineplus: `${MEDLINEPLUS}/dhea-sulfate-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "lh",
    name: "LH",
    article: "an",
    fullName: "Luteinizing hormone",
    query: "LH",
    version: "LH",
    ask: "test my LH",
    medlineplus: `${MEDLINEPLUS}/luteinizing-hormone-lh-levels-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "fsh",
    name: "FSH",
    article: "an",
    fullName: "Follicle-stimulating hormone",
    query: "FSH",
    version: "FSH",
    ask: "test my FSH",
    medlineplus: `${MEDLINEPLUS}/follicle-stimulating-hormone-fsh-levels-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "prolactin",
    name: "prolactin",
    query: "prolactin",
    version: "Prolactin",
    ask: "test my prolactin",
    medlineplus: `${MEDLINEPLUS}/prolactin-levels/`,
    hubs: ["hormones"]
  },
  {
    slug: "igf-1",
    name: "IGF-1",
    fullName: "Insulin-like growth factor 1",
    query: "IGF-1",
    version: "IGF-1 with Z-Score",
    ask: "test my IGF-1",
    medlineplus: `${MEDLINEPLUS}/igf-1-insulin-like-growth-factor-1-test/`,
    hubs: ["hormones"]
  },
  {
    slug: "ca-125",
    name: "CA-125",
    fullName: "Cancer antigen 125",
    query: "CA 125",
    version: "CA 125",
    ask: "test my CA-125",
    medlineplus: `${MEDLINEPLUS}/ca-125-blood-test-ovarian-cancer/`,
    hubs: []
  },
  {
    slug: "ca-19-9",
    name: "CA 19-9",
    fullName: "Cancer antigen 19-9",
    query: "CA 19-9",
    version: "CA 19-9",
    ask: "test my CA 19-9",
    medlineplus: `${MEDLINEPLUS}/ca-19-9-blood-test-pancreatic-cancer/`,
    hubs: []
  },
  {
    slug: "ttg-iga",
    name: "tTG-IgA",
    fullName: "Tissue transglutaminase IgA antibody",
    query: "tTG IgA",
    version: "t-Transglutaminase (tTG) IgA",
    ask: "order me a tTG-IgA test for celiac disease",
    medlineplus: `${MEDLINEPLUS}/celiac-disease-screening/`,
    hubs: []
  },
  {
    slug: "rpr",
    name: "RPR",
    article: "an",
    fullName: "Rapid plasma reagin",
    query: "RPR",
    version: "RPR",
    ask: "test me for syphilis",
    medlineplus: `${MEDLINEPLUS}/syphilis-tests/`,
    hubs: []
  },
  {
    slug: "procalcitonin",
    name: "procalcitonin",
    query: "procalcitonin",
    version: "Procalcitonin",
    ask: "test my procalcitonin",
    medlineplus: `${MEDLINEPLUS}/procalcitonin-test/`,
    hubs: []
  },
  {
    slug: "aso",
    name: "ASO",
    article: "an",
    fullName: "Antistreptolysin O",
    query: "antistreptolysin",
    version: "Antistreptolysin O Ab",
    ask: "test my ASO",
    hubs: []
  }
]

export const PANELS: ReadonlyArray<PanelEntry> = [
  {
    slug: "lipid-panel",
    name: "lipid panel",
    ask: "order me a lipid panel",
    codes: { quest: "7600", labcorp: "303756" },
    medlineplus: `${MEDLINEPLUS}/cholesterol-levels/`,
    hubs: ["heart"]
  },
  {
    slug: "cmp",
    name: "CMP",
    fullName: "Comprehensive metabolic panel",
    ask: "order me a CMP",
    codes: { quest: "10231", labcorp: "322000" },
    medlineplus: `${MEDLINEPLUS}/comprehensive-metabolic-panel-cmp/`,
    hubs: ["metabolic"]
  },
  {
    slug: "cbc",
    name: "CBC",
    fullName: "Complete blood count with differential and platelets",
    ask: "order me a CBC",
    codes: { quest: "6399", labcorp: "005009" },
    medlineplus: `${MEDLINEPLUS}/complete-blood-count-cbc/`,
    hubs: []
  },
  {
    slug: "thyroid-panel",
    name: "thyroid panel",
    fullName: "Thyroid panel with TSH",
    ask: "order me a thyroid panel",
    codes: { quest: "7444", labcorp: "000620" },
    hubs: ["thyroid"]
  },
  {
    slug: "bmp",
    name: "BMP",
    fullName: "Basic metabolic panel",
    ask: "order me a BMP",
    codes: { quest: "10165", labcorp: "322758" },
    medlineplus: `${MEDLINEPLUS}/basic-metabolic-panel-bmp/`,
    hubs: ["metabolic"]
  },
  {
    slug: "liver-panel",
    name: "liver panel",
    fullName: "Hepatic function panel",
    ask: "order me a liver panel",
    codes: { quest: "10256", labcorp: "322755" },
    medlineplus: `${MEDLINEPLUS}/liver-function-tests/`,
    hubs: ["metabolic"]
  },
  {
    slug: "kidney-panel",
    name: "kidney panel",
    fullName: "Renal function panel",
    ask: "order me a kidney panel",
    codes: { quest: "10314", labcorp: "322777" },
    hubs: ["metabolic"]
  },
  {
    slug: "electrolyte-panel",
    name: "electrolyte panel",
    ask: "order me an electrolyte panel",
    codes: { quest: "34392", labcorp: "303754" },
    medlineplus: `${MEDLINEPLUS}/electrolyte-panel/`,
    hubs: ["metabolic"]
  },
  {
    slug: "iron-panel",
    name: "iron panel",
    fullName: "Iron and total iron-binding capacity",
    ask: "order me an iron panel",
    codes: { quest: "7573", labcorp: "001321" },
    medlineplus: `${MEDLINEPLUS}/iron-tests/`,
    hubs: []
  },
  {
    slug: "thyroid-antibodies",
    name: "thyroid antibody panel",
    fullName: "Thyroid peroxidase and thyroglobulin antibodies",
    ask: "order me a thyroid antibody panel",
    codes: { quest: "7260", labcorp: "006684" },
    medlineplus: `${MEDLINEPLUS}/thyroid-antibody-tests/`,
    hubs: ["thyroid"]
  },
  {
    slug: "celiac-panel",
    name: "celiac panel",
    fullName: "Celiac disease antibody panel",
    ask: "order me a celiac panel",
    codes: { quest: "15681", labcorp: "164010" },
    medlineplus: `${MEDLINEPLUS}/celiac-disease-screening/`,
    hubs: []
  }
]

export type Entry = (TestEntry & { readonly kind: "test" }) | (PanelEntry & { readonly kind: "panel" })

export const ENTRIES: ReadonlyArray<Entry> = [
  ...TESTS.map((test) => ({ ...test, kind: "test" as const })),
  ...PANELS.map((panel) => ({ ...panel, kind: "panel" as const }))
]

/** The entry's page: /tests/<slug> or /panels/<slug>. */
export const pathOf = (entry: Entry) => `/${entry.kind}s/${entry.slug}`
