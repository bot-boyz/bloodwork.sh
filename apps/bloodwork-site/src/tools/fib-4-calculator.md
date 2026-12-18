---
description: Free FIB-4 calculator. Enter your age, AST, ALT and platelet count to get your FIB-4 liver fibrosis score, with the Sterling 2006 formula, the published cut-offs (1.30, 1.45, 2.67, 3.25, and 2.0 from age 65) and the CMP and CBC that report its inputs, priced at Quest and Labcorp.
query: fib-4 calculator
updated: 2026-11-24
---
# FIB-4 calculator: liver fibrosis score from AST, ALT, platelets and age

FIB-4 is age times AST, divided by platelet count times the square root of ALT. [Sterling et al., 2006](source:fib4-sterling-2006) built it from routine tests to estimate liver fibrosis without a biopsy. AST and ALT are on a CMP and platelets on a CBC, so one draw gives you all three. If you don't have them, your agent can order both panels at Quest or Labcorp through bloodwork.sh.

## How is FIB-4 calculated?

From [Sterling et al.](source:fib4-sterling-2006):

> “a simple index (FIB-4) was developed: age ([yr] x AST [U/L]) / ((PLT [10(9)/L]) x (ALT [U/L])(1/2))”

In the units a US lab report uses:

```text
FIB-4 = age (years) x AST (U/L) / (platelets (10^3/uL) x sqrt(ALT (U/L)))
```

A platelet count in 10^3/uL is the same number as one in 10^9/L.

## Calculate FIB-4 yourself {#script}

The same arithmetic as the calculator, as a JavaScript function an agent or a spreadsheet can run:

```js
// FIB-4 (Sterling et al., 2006).
// age in years, AST and ALT in U/L (from a CMP), platelets in 10^3/uL (from a CBC).
function fib4(age, ast, alt, platelets) {
  return (age * ast) / (platelets * Math.sqrt(alt))
}

fib4(50, 30, 25, 250) // 1.20
```

## What do the FIB-4 cut-offs mean?

Sterling’s team set two cut-offs in people with HIV and hepatitis C. From [Sterling et al.](source:fib4-sterling-2006):

> “At a cutoff of <1.45 in the validation set, the negative predictive value to exclude advanced fibrosis (stage 4-6) was 90% with a sensitivity of 70%. A cutoff of >3.25 had a positive predictive value of 65% and a specificity of 97%.”

In fatty liver disease, [Shah et al.](source:fib4-shah-2009) found different ones:

> “A FIB4 > or = 2.67 had an 80% positive predictive value and a FIB4 index < or = 1.30 had a 90% negative predictive value.”

A score between the cut-offs doesn’t rule fibrosis in or out. Ask a doctor what your score means for you.

## Does age change the FIB-4 cut-offs?

Yes. Age is in the formula, so the score rises with age alone. [McPherson et al.](source:fib4-mcpherson-2017) tested FIB-4 by age group in people with fatty liver disease. From age 65, they found its specificity for advanced fibrosis “unacceptably low”, “resulting in a high false positive rate”, and proposed a cut-off of 2.0 for that age group. At 35 and under, FIB-4 performed poorly.

## Which blood tests do I need for FIB-4?

You need a [CMP](/panels/cmp) (AST and ALT) and a [CBC](/panels/cbc) (platelets), drawn together. Ordered on their own through bloodwork.sh, they cost:

{prices:cmp,cbc}

Ordered together, your agent gets one quote for one draw at one lab. The lab’s draw and requisition fees are charged once per order, so the total is less than the two prices above added up. Every bloodwork.sh order is booked as a fasting draw: water only for 8 to 12 hours beforehand.
