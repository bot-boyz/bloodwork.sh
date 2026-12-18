// When guidelines say to retest: for an entry whose marker has a recheck or screening interval in a named guideline,
// that guideline's own words, who they apply to, and the source (guides/sources.ts). The test page's `#retest` section
// quotes and links each; an entry without one here has no section. Nothing here is our advice: every interval is the
// guideline's, quoted as we read it.

import type { SourceId } from "../guides/sources"

export type Retest = {
  readonly source: SourceId
  /** Who the guideline's words apply to, as a phrase after "For": "adults taking a statin". */
  readonly population: string
  /** The guideline's words, verbatim. */
  readonly quote: string
}

export const RETEST: Readonly<Record<string, ReadonlyArray<Retest>>> = {
  "lipid-panel": [
    {
      source: "lpa-pmc7403606",
      population: "adults starting a statin or changing its dose",
      quote:
        "Assess adherence and percentage response to LDL-C–lowering medications and lifestyle changes with repeat lipid measurement 4 to 12 weeks after statin initiation or dose adjustment, repeated every 3 to 12 months as needed."
    },
    {
      source: "guideline-pmc12690187",
      population: "adults with diabetes starting a statin or other lipid-lowering therapy",
      quote:
        "Obtain a lipid profile at initiation of statins or other lipid-lowering therapy, 4–12 weeks after initiation or a change in dose, and annually thereafter, as it facilitates monitoring the response to therapy and informs medication-taking behavior."
    },
    {
      source: "guideline-2019-esc-eas-guidelines-for-management-d",
      population: "adults starting or adjusting lipid-lowering treatment",
      quote:
        "After starting treatment: 8 ( ± 4) weeks. After adjustment of treatment: 8 ( ± 4) weeks until the goal is achieved. How often should lipids be tested once a patient has achieved the target or optimal lipid level? Annually"
    }
  ],
  apob: [
    {
      source: "guideline-pmc11734832",
      population:
        "adults whose lipid-lowering therapy is started, raised or lowered (one of the scenarios in which this expert consensus says clinicians may consider measuring apoB)",
      quote:
        "4–12 weeks after changes in LLT (initiation, escalation, or de-escalation) • Determines whether LDL-C, non-HDL-C, and apoB levels are above therapeutic thresholds on treatment"
    }
  ],
  lpa: [
    {
      source: "lpa-pmc9639807",
      population: "adults",
      quote:
        "Lp(a) should be measured at least once in adults, preferably in the first lipid profile, to identify those with high cardiovascular risk."
    },
    {
      source: "lpa-pmc9639807",
      population: "adults",
      quote:
        "With some exceptions (e.g. kidney or liver disease, acute infections), repeated measurement is not required as it does not improve risk prediction."
    },
    {
      source: "guideline-2019-esc-eas-guidelines-for-management-d",
      population: "adults",
      quote:
        "Measurement of Lp(a) should be considered at least once in each person's lifetime, if available, to identify people who have inherited an extremely elevated level of Lp(a) ≥180 mg/dL (≥430 nmoL/L)"
    }
  ],
  hba1c: [
    {
      source: "guideline-pmc12690178",
      population: "people with diabetes",
      quote:
        "6.2 Assess glycemic status at least two times a year, and more frequently (e.g., every 3 months) for individuals not meeting glycemic goals or with recent treatment changes, frequent or severe hypoglycemia or hyperglycemia, or changes in health status"
    },
    {
      source: "guideline-screening-for-prediabetes-and-type-2-dia",
      population: "nonpregnant adults aged 35 to 70 with overweight or obesity whose first result was normal",
      quote:
        "The optimal screening interval for adults with an initial normal glucose test result is uncertain. Screening every 3 years may be a reasonable approach for adults with normal blood glucose levels."
    },
    {
      source: "guideline-pmc12690183",
      population: "people screened who don’t have prediabetes or diabetes",
      quote:
        "2.12c In people without prediabetes or diabetes after screening, repeat screening recommended at a minimum of 3-year intervals is reasonable, sooner with symptoms or change in risk (e.g., weight gain)."
    }
  ],
  glucose: [
    {
      source: "guideline-screening-for-prediabetes-and-type-2-dia",
      population: "nonpregnant adults aged 35 to 70 with overweight or obesity whose first result was normal",
      quote:
        "The optimal screening interval for adults with an initial normal glucose test result is uncertain. Screening every 3 years may be a reasonable approach for adults with normal blood glucose levels."
    },
    {
      source: "guideline-pmc12690183",
      population: "people screened who don’t have prediabetes or diabetes",
      quote:
        "2.12c In people without prediabetes or diabetes after screening, repeat screening recommended at a minimum of 3-year intervals is reasonable, sooner with symptoms or change in risk (e.g., weight gain)."
    }
  ],
  "vitamin-b12": [
    {
      source: "guideline-pmc12690170",
      population:
        "people who have taken metformin for more than 4 years or are at risk of B12 deficiency for other reasons",
      quote:
        "A person who has been taking metformin for more than 4 years or is at risk for vitamin B12 deficiency for other reasons (e.g., vegan dietary pattern, previous gastric/small bowel surgery) should be monitored for vitamin B12 deficiency annually"
    }
  ],
  tsh: [
    {
      source: "guideline-pmc4267409",
      population: "adults with hypothyroidism taking levothyroxine",
      quote:
        "the serum TSH is then repeated in 4–6 weeks, until the TSH target has been reached. Thereafter, serum TSH should be measured in 4–6 months and then yearly to assure stability."
    },
    {
      source: "guideline-pmc4267409",
      population: "pregnant women with overt hypothyroidism taking levothyroxine",
      quote:
        "Serial serum thyrotropin levels should be assessed every 4 weeks during the first half of pregnancy in order to adjust levothyroxine dosing to maintain thyrotropin within the trimester specific range."
    }
  ],
  "thyroid-panel": [
    {
      source: "guideline-pmc4267409",
      population: "adults with hypothyroidism taking levothyroxine",
      quote:
        "the serum TSH is then repeated in 4–6 weeks, until the TSH target has been reached. Thereafter, serum TSH should be measured in 4–6 months and then yearly to assure stability."
    }
  ],
  psa: [
    {
      source: "guideline-edpc-202026-20unabridged-20final-pdf",
      population: "people aged 50 to 69",
      quote:
        "6. Clinicians should offer regular prostate cancer screening every 2 to 4 years to people aged 50 to 69 years."
    },
    {
      source: "guideline-prostate-cancer-screening",
      population: "men aged 70 and older",
      quote: "The USPSTF recommends against PSA-based screening for prostate cancer in men 70 years and older."
    }
  ],
  testosterone: [
    {
      source: "guideline-gender-dysphoria-gender-incongruence",
      population: "transgender people on gender-affirming hormone therapy",
      quote:
        "We suggest regular clinical evaluation for physical changes and potential adverse changes in response to sex steroid hormones and laboratory monitoring of sex steroid hormone levels every 3 months during the first year of hormone therapy for transgender males and females and then once or twice yearly."
    }
  ],
  "free-testosterone": [
    {
      source: "guideline-gender-dysphoria-gender-incongruence",
      population: "transgender people on gender-affirming hormone therapy",
      quote:
        "We suggest regular clinical evaluation for physical changes and potential adverse changes in response to sex steroid hormones and laboratory monitoring of sex steroid hormone levels every 3 months during the first year of hormone therapy for transgender males and females and then once or twice yearly."
    }
  ],
  estradiol: [
    {
      source: "guideline-gender-dysphoria-gender-incongruence",
      population: "transgender people on gender-affirming hormone therapy",
      quote:
        "We suggest regular clinical evaluation for physical changes and potential adverse changes in response to sex steroid hormones and laboratory monitoring of sex steroid hormone levels every 3 months during the first year of hormone therapy for transgender males and females and then once or twice yearly."
    }
  ],
  alt: [
    {
      source: "guideline-2019-esc-eas-guidelines-for-management-d",
      population: "adults starting a statin or raising its dose",
      quote:
        "Before treatment. Once, 8–12 weeks after starting a drug treatment or after dose increase. Routine control of ALT thereafter is not recommended during statin treatment, unless symptoms suggesting liver disease evolve."
    }
  ],
  "liver-panel": [
    {
      source: "guideline-2019-esc-eas-guidelines-for-management-d",
      population: "adults starting a statin or raising its dose",
      quote:
        "Before treatment. Once, 8–12 weeks after starting a drug treatment or after dose increase. Routine control of ALT thereafter is not recommended during statin treatment, unless symptoms suggesting liver disease evolve."
    }
  ],
  cmp: [
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease",
      quote:
        "Practice Point 2.1.1: Assess albuminuria in adults, or albuminuria/proteinuria in children, and GFR at least annually in people with CKD."
    },
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease starting or raising an ACE inhibitor or ARB",
      quote:
        "Practice Point 3.6.2: Changes in BP, serum creatinine, and serum potassium should be checked within 2–4 weeks of initiation or increase in the dose of a RASi, depending on the current GFR and serum potassium."
    },
    {
      source: "guideline-2019-esc-eas-guidelines-for-management-d",
      population: "adults starting a statin or raising its dose",
      quote:
        "Before treatment. Once, 8–12 weeks after starting a drug treatment or after dose increase. Routine control of ALT thereafter is not recommended during statin treatment, unless symptoms suggesting liver disease evolve."
    }
  ],
  bmp: [
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease",
      quote:
        "Practice Point 2.1.1: Assess albuminuria in adults, or albuminuria/proteinuria in children, and GFR at least annually in people with CKD."
    },
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease starting or raising an ACE inhibitor or ARB",
      quote:
        "Practice Point 3.6.2: Changes in BP, serum creatinine, and serum potassium should be checked within 2–4 weeks of initiation or increase in the dose of a RASi, depending on the current GFR and serum potassium."
    }
  ],
  "kidney-panel": [
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease",
      quote:
        "Practice Point 2.1.1: Assess albuminuria in adults, or albuminuria/proteinuria in children, and GFR at least annually in people with CKD."
    },
    {
      source: "guideline-pmc12690176",
      population: "people with type 1 diabetes for 5 years or more and everyone with type 2 diabetes",
      quote:
        "11.1a Assess kidney function with random urine albumin-to-creatinine ratio (UACR) and estimated glomerular filtration rate (eGFR) at least annually in people with type 1 diabetes with duration of ≥5 years and in all people with type 2 diabetes regardless of treatment."
    },
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease starting or raising an ACE inhibitor or ARB",
      quote:
        "Practice Point 3.6.2: Changes in BP, serum creatinine, and serum potassium should be checked within 2–4 weeks of initiation or increase in the dose of a RASi, depending on the current GFR and serum potassium."
    }
  ],
  "electrolyte-panel": [
    {
      source: "guideline-kdigo-2024-ckd-guideline-pdf",
      population: "people with chronic kidney disease starting or raising an ACE inhibitor or ARB",
      quote:
        "Practice Point 3.6.2: Changes in BP, serum creatinine, and serum potassium should be checked within 2–4 weeks of initiation or increase in the dose of a RASi, depending on the current GFR and serum potassium."
    }
  ],
  cbc: [
    {
      source: "guideline-kdigo-2026-anemia-in-ckd-guideline-pdf",
      population: "people with chronic kidney disease treated with iron",
      quote:
        "In people with CKD treated with iron, it is reasonable to test hemoglobin (Hb), ferritin, and TSAT every 3 months for those with CKD not receiving dialysis or CKD G5PD and every 1–3 months for those with CKD G5HD."
    }
  ],
  ferritin: [
    {
      source: "guideline-kdigo-2026-anemia-in-ckd-guideline-pdf",
      population: "people with chronic kidney disease treated with iron",
      quote:
        "In people with CKD treated with iron, it is reasonable to test hemoglobin (Hb), ferritin, and TSAT every 3 months for those with CKD not receiving dialysis or CKD G5PD and every 1–3 months for those with CKD G5HD."
    }
  ],
  rpr: [
    {
      source: "guideline-pmc8344968",
      population: "people treated for primary or secondary syphilis",
      quote:
        "Clinical and serologic evaluation should be performed at 6 and 12 months after treatment; more frequent evaluation might be prudent if opportunity for follow-up is uncertain or if repeat infection is a clinical concern."
    }
  ],
  "iron-panel": [
    {
      source: "guideline-kdigo-2026-anemia-in-ckd-guideline-pdf",
      population: "people with chronic kidney disease treated with iron",
      quote:
        "In people with CKD treated with iron, it is reasonable to test hemoglobin (Hb), ferritin, and TSAT every 3 months for those with CKD not receiving dialysis or CKD G5PD and every 1–3 months for those with CKD G5HD."
    }
  ]
}
