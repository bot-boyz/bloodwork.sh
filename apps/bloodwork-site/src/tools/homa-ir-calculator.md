---
description: Free HOMA-IR calculator. Enter fasting glucose (mg/dL or mmol/L) and fasting insulin (uIU/mL or pmol/L) to get your HOMA-IR score, with the Matthews 1985 formula, published cut-offs and the two tests you need, priced at Quest and Labcorp.
query: homa-ir calculator
updated: 2026-11-24
---
# HOMA-IR calculator: insulin resistance from fasting glucose and insulin

HOMA-IR is fasting glucose in mg/dL times fasting insulin in uIU/mL, divided by 405. It comes from the homeostasis model assessment of [Matthews et al., 1985](source:homa-matthews-1985). Enter both numbers from the same fasting draw to get your score. If you don’t have a fasting insulin result, your agent can order both tests at Quest or Labcorp through bloodwork.sh.

## How is HOMA-IR calculated?

The formula is fasting glucose times fasting insulin, divided by a constant that depends on the glucose unit:

```text
HOMA-IR = glucose (mg/dL) × insulin (uIU/mL) / 405
HOMA-IR = glucose (mmol/L) × insulin (uIU/mL) / 22.5
```

Insulin reported in pmol/L is divided by 6 to get uIU/mL.

## Calculate HOMA-IR yourself {#script}

The same arithmetic as the calculator, as a JavaScript function an agent or a spreadsheet can run:

```js
// HOMA-IR from one fasting draw (Matthews et al., 1985).
// glucose in mg/dL (or mmol/L), insulin in uIU/mL (or pmol/L).
function homaIr(glucose, insulin, glucoseUnit = "mg/dL", insulinUnit = "uIU/mL") {
  const glucoseMgDl = glucoseUnit === "mmol/L" ? glucose * 18.016 : glucose
  const insulinUiuMl = insulinUnit === "pmol/L" ? insulin / 6 : insulin
  return (glucoseMgDl * insulinUiuMl) / 405
}

homaIr(90, 10) // 2.22
```

## Where does the HOMA-IR formula come from?

[Wallace, Levy and Matthews](source:homa-wallace-2004) describe where this formula came from:

> “The original HOMA model was described in 1985 with a formula for approximate estimation. The computer model is available but has not been as widely used as the approximation formulae.”

## What is a normal HOMA-IR?

There isn’t a single cut-off. [Gayoso-Diz et al.](source:homa-gayoso-diz-2013) studied 2,459 Spanish adults and reported:

> “There is great variability in the threshold homeostasis model assessment of insulin resistance (HOMA-IR) levels to define insulin resistance.”

> “In Spanish population the threshold value of HOMA-IR drops from 3.46 using 90th percentile criteria to 2.05 taking into account of MetS components. In non-diabetic women, but no in men, we found a significant non-linear effect of age on the accuracy of HOMA-IR. In non-diabetic men, the cut-off values were 1.85.”

Ask a doctor what your score means for you.

## How precise is one HOMA-IR score?

The original paper says one estimate is imprecise. From [Matthews et al.](source:homa-matthews-1985):

> “The low precision of the estimates from the model (coefficients of variation: 31% for insulin resistance and 32% for beta-cell deficit) limits its use”

Both numbers have to come from the same morning’s fasting draw. A glucose from one day and an insulin from another don’t give a HOMA-IR.

## Which blood tests do I need for HOMA-IR?

You need a fasting glucose and a fasting insulin, drawn together. Ordered on their own through bloodwork.sh, they cost:

{prices:glucose,fasting-insulin}

Ordered together, your agent gets one quote for one draw at one lab. The lab’s draw and requisition fees are charged once per order, so the total is less than the two prices above added up. Every bloodwork.sh order is booked as a fasting draw: water only for 8 to 12 hours beforehand. A [CMP](/panels/cmp) also reports glucose, if you want the rest of the metabolic panel from the same draw.
