---
description: Free LDL calculator. Enter total cholesterol, HDL and triglycerides (mg/dL or mmol/L) to get LDL by the Friedewald and NIH (Sampson) equations, plus non-HDL, total/HDL, triglyceride/HDL, LDL/HDL and remnant cholesterol, with the formulas, their sources and the lipid panel priced at Quest and Labcorp.
query: ldl calculator
updated: 2026-11-24
---
# LDL calculator: LDL cholesterol and cholesterol ratios from a lipid panel

A lipid panel measures total cholesterol, HDL and triglycerides, and most labs calculate LDL from those three. This calculator works out LDL two ways: by the Friedewald equation, total cholesterol minus HDL minus triglycerides divided by 5, and by the newer NIH equation from [Sampson et al., 2020](source:ldl-sampson-2020). It also gives non-HDL, total/HDL, triglyceride/HDL, LDL/HDL and remnant cholesterol. If you don't have a recent lipid panel, your agent can order one at Quest or Labcorp through bloodwork.sh.

## How is LDL calculated?

The Friedewald equation subtracts HDL and an estimate of VLDL cholesterol (triglycerides divided by 5) from total cholesterol. [Sampson et al.](source:ldl-sampson-2020) say where it goes wrong:

> “The main source of error in this equation is the TGs/5 term, which serves as an estimate of very low-density lipoprotein-cholesterol (VLDL-C).”

Their NIH equation estimates that VLDL term from triglycerides and non-HDL cholesterol instead. In mg/dL:

```text
Friedewald:  LDL = TC - HDL - TG / 5                       (not valid from TG 400)
NIH:         LDL = TC / 0.948 - HDL / 0.971
                   - (TG / 8.56 + TG x nonHDL / 2140 - TG^2 / 16100) - 9.44
                                                           (valid to TG 800)
non-HDL    = TC - HDL
remnant    = TC - HDL - LDL
```

From [their abstract](source:ldl-sampson-2020):

> “The new equation calculates the LDL-C level in patients with TG levels up to 800 mg/dL as accurately as the Friedewald equation does for TG levels less than 400 mg/dL”

Labcorp’s [lipid panel](/panels/lipid-panel) reports its LDL as “LDL Chol Calc (NIH)”, the same equation.

## Calculate LDL and the ratios yourself {#script}

The same arithmetic as the calculator, as a JavaScript function an agent or a spreadsheet can run:

```js
// LDL by the Friedewald and NIH (Sampson et al., 2020) equations, and the ratios.
// total cholesterol, HDL and triglycerides in mg/dL
// (from mmol/L: cholesterol x 38.67, triglycerides x 88.57).
function lipids(total, hdl, triglycerides) {
  const nonHdl = total - hdl
  const nih =
    total / 0.948 -
    hdl / 0.971 -
    (triglycerides / 8.56 + (triglycerides * nonHdl) / 2140 - triglycerides ** 2 / 16100) -
    9.44
  return {
    friedewald: triglycerides < 400 ? total - hdl - triglycerides / 5 : undefined,
    nih: triglycerides <= 800 ? nih : undefined,
    nonHdl,
    totalHdl: total / hdl,
    triglyceridesHdl: triglycerides / hdl,
    ldlHdl: triglycerides <= 800 ? nih / hdl : undefined,
    remnant: triglycerides <= 800 ? total - hdl - nih : undefined
  }
}

lipids(200, 50, 150) // { friedewald: 120, nih: 123.4, nonHdl: 150, totalHdl: 4, triglyceridesHdl: 3, ... }
```

## What are healthy cholesterol levels?

[MedlinePlus](source:medlineplus-cholesterol-levels) lists these healthy levels for men and women age 20 or older:

- Total cholesterol: less than 200 mg/dL
- Non-HDL: less than 130 mg/dL
- LDL: less than 100 mg/dL
- HDL: 60 mg/dL or more is best; less than 40 mg/dL is low for men, and less than 50 mg/dL for women

> “In general, low LDL levels and high HDL cholesterol levels are good for heart health.”

On a calculated LDL, MedlinePlus says:

> “The LDL listed on your results may say "calculated." This means that your LDL level is an estimate based on your total cholesterol, HDL, and triglycerides.”

Ask a doctor what your numbers mean for you.

## Which blood test do I need for LDL?

A [lipid panel](/panels/lipid-panel) reports total cholesterol, HDL and triglycerides. Through bloodwork.sh it costs:

{prices:lipid-panel}

Every bloodwork.sh order is booked as a fasting draw: water only for 8 to 12 hours beforehand. If you also want an [ApoB](/tests/apob) or [Lp(a)](/tests/lpa) test, your agent can add it to the same order.
