---
description: Free PhenoAge calculator. Enter nine results from a CMP, a CBC with differential and an hs-CRP test, plus your age, to get your Levine Phenotypic Age (biological age), with the formula, its sources and the three tests priced at Quest and Labcorp.
query: biological age calculator
updated: 2026-11-24
---
# PhenoAge calculator: biological age from nine blood test results

PhenoAge (Phenotypic Age) is a biological age built from your age and nine routine blood results: albumin, creatinine, glucose, CRP, lymphocyte percent, mean cell volume, red cell distribution width, alkaline phosphatase and white blood cell count. [Levine et al., 2018](source:phenoage-levine-2018) published it, and [Liu et al.](source:phenoage-liu-2018) describe it as a measure “representing the expected age within the population that corresponds to a person's estimated mortality risk.” A CMP, a CBC with differential and an hs-CRP test report all nine, and your agent can order the three together through bloodwork.sh.

## How is PhenoAge calculated?

The nine results and your age go into a weighted sum, `xb`. That sum is converted into a 10-year mortality score, and the score is converted into years. The weights are from Table 1 of [Levine et al.](source:phenoage-levine-2018), in that table’s units:

```text
xb = -19.907
     - 0.0336 × albumin (g/L)
     + 0.0095 × creatinine (umol/L)
     + 0.1953 × glucose (mmol/L)
     + 0.0954 × ln(CRP in mg/dL)
     - 0.0120 × lymphocyte percent (%)
     + 0.0268 × mean cell volume (fL)
     + 0.3306 × red cell distribution width (%)
     + 0.00188 × alkaline phosphatase (U/L)
     + 0.0554 × white blood cell count (1000 cells/uL)
     + 0.0804 × age (years)

mortality score = 1 - exp(-exp(xb) × (exp(120 × 0.0076927) - 1) / 0.0076927)
PhenoAge = 141.50 + ln(-0.00553 × ln(1 - mortality score)) / 0.09165
```

The calculator takes the units US lab reports use and converts them: albumin g/dL × 10, creatinine mg/dL × 88.42, glucose mg/dL / 18.016, and hs-CRP mg/L / 10.

## Calculate PhenoAge yourself {#script}

The same arithmetic as the calculator, as a JavaScript function an agent or a spreadsheet can run. It takes the units US lab reports use:

```js
// PhenoAge in years (Levine et al., 2018; Liu et al., 2018).
// age in years, albumin g/dL, creatinine mg/dL, glucose mg/dL (fasting), crp = hs-CRP in mg/L,
// lymphocytePercent %, mcv fL, rdw %, alp U/L, wbc in thousand cells per uL.
function phenoAge({ age, albumin, creatinine, glucose, crp, lymphocytePercent, mcv, rdw, alp, wbc }) {
  const xb =
    -19.907 -
    0.0336 * (albumin * 10) + // g/L
    0.0095 * (creatinine * 88.42) + // umol/L
    0.1953 * (glucose / 18.016) + // mmol/L
    0.0954 * Math.log(crp / 10) - // ln of mg/dL
    0.012 * lymphocytePercent +
    0.0268 * mcv +
    0.3306 * rdw +
    0.00188 * alp +
    0.0554 * wbc +
    0.0804 * age
  const gamma = 0.0076927
  const mortality = 1 - Math.exp((-Math.exp(xb) * (Math.exp(120 * gamma) - 1)) / gamma)
  return 141.50225 + Math.log(-0.00553 * Math.log(1 - mortality)) / 0.09165
}

phenoAge({ age: 40, albumin: 4.5, creatinine: 0.9, glucose: 90, crp: 1, lymphocytePercent: 30, mcv: 90, rdw: 13, alp: 70, wbc: 6 }) // 34.7
```

If your hs-CRP comes back below the lab's reporting limit (for example "<0.3"), use that limit.

## What does a PhenoAge result mean?

Levine’s team built the score so it reads in years. A PhenoAge below your age means your nine results look like those of people in the study population who were younger than you. From [Levine et al.](source:phenoage-levine-2018):

> “Based on this model, we estimated the 10-year (120 months) mortality risk of the j-the individual. Next, the mortality score was converted into units of years”

It’s a research measure from US population data, not a diagnosis. Ask a doctor what a result means for you.

## Do I need to fast for a PhenoAge blood test?

Glucose is one of the nine inputs, and the validation sample was fasted. From [Liu et al.](source:phenoage-liu-2018):

> “We excluded participants with missing data on biomarkers or who did not complete at least 8 hours of fasting prior to blood sampling”

Every bloodwork.sh order is booked as a fasting draw: water only for 8 to 12 hours beforehand.

## Which blood tests do I need for PhenoAge?

You need a [CMP](/panels/cmp) (albumin, creatinine, glucose, alkaline phosphatase), a [CBC with differential](/panels/cbc) (lymphocyte percent, mean cell volume, red cell distribution width, white blood cell count) and an [hs-CRP](/tests/hs-crp) test. Ordered on their own through bloodwork.sh, they cost:

{prices:cmp,cbc,hs-crp}

Ordered together, your agent gets one quote for one draw at one lab. The lab’s draw and requisition fees are charged once per order, so the total is less than the three prices above added up.
