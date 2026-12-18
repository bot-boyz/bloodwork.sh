// The sample order the video follows: one patient (Sam, made up) asking for ApoB and Lp(a) near Austin, TX. The tests'
// codes and card prices are the real ones on the day the video was made: what quote answered for these two tests in
// Texas, each line its share of the card price. The center, times, ids and results are made up, and the video labels
// them as a sample.

export const ZIP = "78704"

export const PATIENT = { first: "Sam", email: "sam@example.com" }

export const QUOTE_ID = "q_3f2a9c41d07b4e6e8a5f19c2b7d40e11"

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export const money = (cents: number) => USD.format(cents / 100)

/** The quote at each lab: each test's and fee's line of the card price, the card price and the wallet price. */
export const QUEST = {
  tests: [
    { name: "Apolipoprotein B", code: "5224", cardCents: 875 },
    { name: "Lipoprotein (a)", code: "34604", cardCents: 1517 }
  ],
  fees: [
    { name: "Physician order review", cardCents: 117 },
    { name: "Blood draw", cardCents: 991 }
  ],
  cardCents: 3500,
  walletCents: 3395
}

export const LABCORP = {
  tests: [
    { name: "Apolipoprotein B", code: "167015", cardCents: 1832 },
    { name: "Lipoprotein (a)", code: "120188", cardCents: 1244 }
  ],
  fees: [
    { name: "Physician order review", cardCents: 116 },
    { name: "Blood draw", cardCents: 790 }
  ],
  cardCents: 3982,
  walletCents: 3863
}

/** The sample's center and times: made up. */
export const SITE = { name: "Quest Diagnostics", distance: "1.8 mi", code: "QSAMPLE01" }

export const TIMES = ["Tue 7:30 AM", "Tue 8:15 AM", "Tue 9:00 AM", "Wed 7:00 AM"]

/** The site's sample values (bloodwork-site's sections/Results.tsx), for these two markers: not a real patient's. */
export const RESULTS = [
  { marker: "Apolipoprotein B", value: "112", unit: "mg/dL", range: "< 90", flag: "high" },
  { marker: "Lipoprotein (a)", value: "38", unit: "nmol/L", range: "< 75", flag: "normal" }
] as const
