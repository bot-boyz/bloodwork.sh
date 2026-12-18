// The calculators' arithmetic (ToolPage.tsx), in the units US lab reports use. Pure, so the e2e checks it too.

/** mg/dL of glucose per mmol/L. */
export const GLUCOSE_MG_PER_MMOL = 18.016

/** pmol/L of insulin per µIU/mL. */
export const INSULIN_PMOL_PER_UIU = 6

/**
 * HOMA-IR from fasting glucose (mg/dL) and fasting insulin (µIU/mL): Matthews et al. 1985's approximation, glucose ×
 * insulin ÷ 22.5 with glucose in mmol/L, which is ÷ 405 with glucose in mg/dL.
 */
export const homaIr = (glucoseMgDl: number, insulinUiuMl: number) => (glucoseMgDl * insulinUiuMl) / 405

export type PhenoAgeInput = {
  readonly age: number
  /** g/dL, as the CMP reports it. */
  readonly albumin: number
  /** mg/dL. */
  readonly creatinine: number
  /** mg/dL. */
  readonly glucose: number
  /** mg/L, as hs-CRP reports it. */
  readonly crp: number
  /** %. */
  readonly lymphocytePercent: number
  /** fL. */
  readonly mcv: number
  /** %. */
  readonly rdw: number
  /** U/L. */
  readonly alp: number
  /** thousand cells per µL. */
  readonly wbc: number
}

// Levine et al. 2018's 10-year Gompertz model: Table 1's weights (in the model's units: albumin g/L, creatinine µmol/L,
// glucose mmol/L, ln CRP in mg/dL), its intercept and the mortality score's shape γ, converted to years by the
// age-only model as Liu et al. 2018 print it (141.50, 0.00553, 0.09165).
const GAMMA = 0.0076927

/** Phenotypic Age in years, and the 10-year mortality score it's converted from. */
export const phenoAge = (input: PhenoAgeInput) => {
  const xb =
    -19.907 -
    0.0336 * (input.albumin * 10) +
    0.0095 * (input.creatinine * 88.42) +
    0.1953 * (input.glucose / GLUCOSE_MG_PER_MMOL) +
    0.0954 * Math.log(input.crp / 10) -
    0.012 * input.lymphocytePercent +
    0.0268 * input.mcv +
    0.3306 * input.rdw +
    0.00188 * input.alp +
    0.0554 * input.wbc +
    0.0804 * input.age

  const mortality = 1 - Math.exp((-Math.exp(xb) * (Math.exp(120 * GAMMA) - 1)) / GAMMA)

  return { years: 141.50225 + Math.log(-0.00553 * Math.log(1 - mortality)) / 0.09165, mortality }
}

/** FIB-4 (Sterling et al. 2006): age × AST ÷ (platelets × √ALT), AST and ALT in U/L, platelets in 10⁹/L (= 10³/µL). */
export const fib4 = (age: number, ast: number, alt: number, platelets: number) =>
  (age * ast) / (platelets * Math.sqrt(alt))

/** mg/dL of cholesterol per mmol/L. */
export const CHOLESTEROL_MG_PER_MMOL = 38.67

/** mg/dL of triglycerides per mmol/L. */
export const TRIGLYCERIDES_MG_PER_MMOL = 88.57

/**
 * LDL cholesterol and the ratios from a lipid panel's total cholesterol, HDL and triglycerides (all mg/dL): LDL by the
 * Friedewald equation (TC − HDL − TG/5, not valid from 400 mg/dL of triglycerides) and by Sampson et al. 2020's NIH
 * equation (valid to 800), and the ratios with the NIH LDL.
 */
export const lipids = (total: number, hdl: number, triglycerides: number) => {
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
