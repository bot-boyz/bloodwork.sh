// Every source a comparison, an article or a test page's retest section cites: its title, who published it, its URL
// and the day we read it. A page cites one with a `source:<id>` link (prose.ts) or by id (retest.ts), and lists what
// it cites under its text. The site e2e checks that every URL here resolves. A competitor's fact or price is on the
// page only with its source; one we couldn't source is left out.

export type Source = {
  readonly title: string
  readonly publisher: string
  readonly url: string
  /** The day we read it (YYYY-MM-DD). */
  readonly checked: string
}

const CHECKED = "2026-11-19"

const source = (title: string, publisher: string, url: string, checked = CHECKED): Source => ({
  title,
  publisher,
  url,
  checked
})

export const SOURCES = {
  "goodlabs-apolipoprotein-b": source("Apolipoprotein B", "Goodlabs", "https://goodlabs.com/tests/apolipoprotein-b"),
  "goodlabs-lipid-panel": source("Lipid Panel", "Goodlabs", "https://goodlabs.com/tests/lipid-panel"),
  "goodlabs-comprehensive-metabolic-panel-cmp": source(
    "Comprehensive Metabolic Panel (CMP)",
    "Goodlabs",
    "https://goodlabs.com/tests/comprehensive-metabolic-panel-cmp"
  ),
  "goodlabs-hemoglobin-a1c-hba1c": source(
    "Hemoglobin A1c (HbA1c)",
    "Goodlabs",
    "https://goodlabs.com/tests/hemoglobin-a1c-hba1c"
  ),
  "goodlabs-lipoprotein-a": source("Lipoprotein (a)", "Goodlabs", "https://goodlabs.com/tests/lipoprotein-a"),
  "goodlabs-billing-payments-hsa-fsa-receipts": source(
    "Billing, Payments, HSA/FSA & Receipts",
    "Goodlabs",
    "https://help.goodlabs.com/en/articles/14895572-billing-payments-hsa-fsa-receipts"
  ),
  "goodlabs-faq": source(
    "FAQ — Donating, Free Testing With a Donation, and Results",
    "Goodlabs",
    "https://goodlabs.com/faq"
  ),
  "goodlabs-order-quest-or-labcorp-tests-with-goodla": source(
    "Order Quest or Labcorp Tests with Goodlabs",
    "Goodlabs",
    "https://help.goodlabs.com/en/articles/13921442-order-quest-or-labcorp-tests-with-goodlabs"
  ),
  "goodlabs-llms": source("Goodlabs", "Goodlabs", "https://goodlabs.com/llms.txt"),
  "goodlabs-connect-ai": source("Connect Goodlabs to your AI", "Goodlabs", "https://goodlabs.com/connect-ai"),
  "goodlabs-lab-test-policies-for-minors": source(
    "Lab Test Policies for Minors",
    "Goodlabs",
    "https://help.goodlabs.com/en/articles/14080297-lab-test-policies-for-minors"
  ),
  "goodlabs-how-goodlabs-works-complete-process-guid": source(
    "How Goodlabs Works: Complete Process Guide",
    "Goodlabs",
    "https://help.goodlabs.com/en/articles/14889577-how-goodlabs-works-complete-process-guide"
  ),
  "goodlabs-how-long-do-lab-results-take": source(
    "How Long Do Lab Results Take",
    "Goodlabs",
    "https://help.goodlabs.com/en/articles/14457359-how-long-do-lab-results-take"
  ),
  "quest-health-14004m": source(
    "Heart Health Panel with ApoB, Lipoprotein A & hs-CRP",
    "Quest Health",
    "https://www.questhealth.com/product/advanced-heart-health-test-panel-with-apob/14004M.html"
  ),
  "quest-health-94355m": source(
    "Cholesterol Blood Test | Lipid Panel Test",
    "Quest Health",
    "https://www.questhealth.com/product/cholesterol-lipid-panel/94355M.html"
  ),
  "quest-health-10231m": source(
    "Comprehensive Metabolic Panel | CMP Blood Test | CMP-14",
    "Quest Health",
    "https://www.questhealth.com/product/comprehensive-metabolic-panel-cmp/10231M.html"
  ),
  "quest-health-496m": source(
    "Hemoglobin A1c (HbA1c) Test | A1c Blood Test",
    "Quest Health",
    "https://www.questhealth.com/product/hemoglobin-a1c-hba1c-test/496M.html",
    "2026-12-04"
  ),
  "quest-health-36127m": source(
    "TSH Lab Test | Thyroid Function Test (Blood)",
    "Quest Health",
    "https://www.questhealth.com/product/thyroid-tsh-function-test/36127M.html"
  ),
  "quest-health-34604m": source(
    "Lp(a) Blood Test | Lipoprotein(a) Blood Test",
    "Quest Health",
    "https://www.questhealth.com/product/lipoprotein-a-lpa-test/34604M.html"
  ),
  "quest-health-help-center": source(
    "Help Center | Customer Care",
    "Quest Health",
    "https://www.questhealth.com/help-center.html"
  ),
  "quest-health-purchasing-a-quest-test": source(
    "FAQs: Purchasing a Test Online",
    "Quest Health",
    "https://www.questhealth.com/faqs/purchasing-a-quest-test.html"
  ),
  "quest-health-payment-options": source(
    "FAQs: Payment Options & Details",
    "Quest Health",
    "https://www.questhealth.com/faqs/payment-options.html"
  ),
  "quest-health-getting-lab-test-results": source(
    "FAQs: Getting Lab Test Results",
    "Quest Health",
    "https://www.questhealth.com/faqs/getting-lab-test-results.html"
  ),
  "labcorp-ondemand-apob-test": source(
    "ApoB Blood Test for Cardiovascular Risk",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/apob-test"
  ),
  "labcorp-ondemand-cholesterol-test-lipid-panel": source(
    "Assess Your Cholesterol with a Lipid Panel",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/cholesterol-test-lipid-panel"
  ),
  "labcorp-ondemand-comprehensive-metabolic-panel": source(
    "Discover Your Metabolic Health with Labcorp OnDemand's CMP Test",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/comprehensive-metabolic-panel"
  ),
  "labcorp-ondemand-diabetes-risk-hba1c-test": source(
    "Diabetes Screening: HbA1c Blood Test",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/diabetes-risk-hbA1c-test"
  ),
  "labcorp-ondemand-lipoprotein-a-test": source(
    "Lp(a) Blood Test for Heart Risk Insights",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/lipoprotein-a-test"
  ),
  "labcorp-ondemand-how-do-i-get-a-physician-order-for-testi": source(
    "How do I get a physician order for testing?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360044203813-How-do-I-get-a-physician-order-for-testing"
  ),
  "labcorp-ondemand-are-there-any-additional-fees-at-the-lab": source(
    "Are there any additional fees at the lab?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360043703614-Are-there-any-additional-fees-at-the-lab"
  ),
  "labcorp-ondemand-how-do-subscriptions-work": source(
    "How do subscriptions work?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/42400510979219-How-do-subscriptions-work"
  ),
  "labcorp-ondemand-why-do-i-need-to-create-an-account": source(
    "Why do I need to create an account?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360043702554-Why-do-I-need-to-create-an-account"
  ),
  "labcorp-ondemand-home": source(
    "Order Lab Tests from Home Without a Doctor's Visit",
    "Labcorp OnDemand",
    "https://ondemand.labcorp.com"
  ),
  "labcorp-ondemand-can-i-use-my-hsa-or-fsa-dollars-to-pay-f": source(
    "Can I use my HSA or FSA dollars to pay for tests?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360043703634-Can-I-use-my-HSA-or-FSA-dollars-to-pay-for-tests"
  ),
  "labcorp-ondemand-where-do-i-go-for-testing": source(
    "Where do I go for testing?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360044223353-Where-do-I-go-for-testing"
  ),
  "labcorp-ondemand-how-do-i-download-or-print-my-results-re": source(
    "How do I download or print my results report?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/360043703754-How-do-I-download-or-print-my-results-report"
  ),
  "labcorp-ondemand-i-want-my-test-results-to-appear-in-my-a": source(
    "I want my test results to appear in my Apple Health account: what do I need to do?",
    "Labcorp OnDemand",
    "https://support.ondemand.labcorp.com/hc/en-us/articles/15002449689107-I-want-my-test-results-to-appear-in-my-Apple-Health-account-What-do-I-need-to-do"
  ),
  "function-pricing": source("Function Health pricing", "Function Health", "https://www.functionhealth.com/pricing"),
  "function-faq": source("Function Health FAQs", "Function Health", "https://www.functionhealth.com/faq"),
  "function-llms": source("Function Health", "Function Health", "https://www.functionhealth.com/llms.txt"),
  "picardo-llms": source("Picardo", "Picardo", "https://picardo.health/llms.txt"),
  "picardo-labs": source("Order blood tests online", "Picardo", "https://picardo.health/labs"),
  "picardo-167015": source("Apolipoprotein B", "Picardo", "https://picardo.health/labs/tests/167015.md"),
  "picardo-120188": source("Lipoprotein(a)", "Picardo", "https://picardo.health/labs/tests/120188.md"),
  "picardo-001453": source("Hemoglobin (Hb) A1c", "Picardo", "https://picardo.health/labs/tests/001453.md"),
  "picardo-303756": source("Lipid Panel", "Picardo", "https://picardo.health/labs/tests/303756.md"),
  "testwell-home": source(
    "TestWell — Order Lab Tests Online | Save Up to 80%",
    "TestWell",
    "https://www.test-well.com/"
  ),
  "testwell-pricing": source("Pricing — Save Up to 80% on Lab Tests", "TestWell", "https://www.test-well.com/pricing"),
  "testwell-developers": source(
    "Developers & AI Agents — API, MCP Server, Markdown",
    "TestWell",
    "https://www.test-well.com/developers",
    "2026-11-25"
  ),
  "testwell-apolipoprotein-b": source(
    "ApoB Blood Test (Apolipoprotein B)",
    "TestWell",
    "https://www.test-well.com/tests/apolipoprotein-b"
  ),
  "testwell-lipoprotein-a": source("Lipoprotein(a) Test", "TestWell", "https://www.test-well.com/tests/lipoprotein-a"),
  "testwell-lipid-panel": source(
    "Lipid Panel (Cholesterol Test)",
    "TestWell",
    "https://www.test-well.com/tests/lipid-panel"
  ),
  "testwell-hemoglobin-a1c": source(
    "Hemoglobin A1c Test",
    "TestWell",
    "https://www.test-well.com/tests/hemoglobin-a1c"
  ),
  "testwell-llms": source(
    "TestWell — Affordable Lab Tests Without Insurance",
    "TestWell",
    "https://www.test-well.com/llms.txt"
  ),
  "testwell-terms": source("Terms of Service", "TestWell", "https://www.test-well.com/terms"),
  "justlabs-llms": source("JustLabs", "JustLabs", "https://justlabs.health/llms.txt", "2026-11-20"),
  "justlabs-developers": source(
    "Developers & AI Agents — MCP App, Quote API | JustLabs",
    "JustLabs",
    "https://justlabs.health/developers",
    "2026-11-20"
  ),
  "vitals-mcp": source(
    "Vitals Vault MCP Server | Read-Only Biomarker Tools",
    "Vitals Vault",
    "https://www.vitalsvault.com/developers/mcp"
  ),
  "claude-connectors-getting-started-with-custom-connectors-u": source(
    "Get started with custom connectors using remote MCP",
    "Anthropic",
    "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    "2026-11-24"
  ),
  "chatgpt-connectors-developer-mode-and-mcp-apps-in-chatgpt": source(
    "Connecting custom MCP servers in ChatGPT",
    "OpenAI",
    "https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt",
    "2026-11-24"
  ),
  "chatgpt-connectors-custom-mcp-server": source(
    "Add custom MCP server",
    "OpenAI",
    "https://developers.openai.com/api/docs/guides/custom-mcp-server",
    "2026-11-24"
  ),
  "chatgpt-connectors-connect-chatgpt": source(
    "Connect and test your plugin – Plugins",
    "OpenAI",
    "https://developers.openai.com/plugins/deploy/connect-chatgpt",
    "2026-11-24"
  ),
  "results-upload-what-kinds-of-documents-can-i-upload-to": source(
    "Upload files to Claude",
    "Anthropic",
    "https://support.claude.com/en/articles/8241126-what-kinds-of-documents-can-i-upload-to-claude-ai"
  ),
  "results-upload-file-uploads-faq": source(
    "Uploading files and audio to ChatGPT",
    "OpenAI",
    "https://help.openai.com/en/articles/8555545-file-uploads-faq"
  ),
  "results-upload-health-in-chatgpt": source(
    "Health in ChatGPT",
    "OpenAI",
    "https://help.openai.com/en/articles/20001036-health-in-chatgpt"
  ),
  "results-upload-healthcare-life-sciences": source(
    "Advancing Claude in healthcare and the life sciences",
    "Anthropic",
    "https://www.anthropic.com/news/healthcare-life-sciences"
  ),
  "results-upload-using-the-healthex-connector-in-claude": source(
    "Using the HealthEx Connector in Claude",
    "Anthropic",
    "https://academy.claude.com/tutorials/using-the-healthex-connector-in-claude"
  ),
  "results-upload-using-the-function-connector-in-claude": source(
    "Using the Function Connector in Claude",
    "Anthropic",
    "https://academy.claude.com/tutorials/using-the-function-connector-in-claude"
  ),
  "ny-nj-ri-direct-to-consumer-blood-testing": source(
    "Direct-to-consumer blood testing - Wikipedia",
    "Wikipedia",
    "https://en.wikipedia.org/wiki/Direct-to-consumer_blood_testing"
  ),
  "ny-nj-ri-direct-to-consumer-laboratory-testing": source(
    "Direct-to-consumer laboratory testing",
    "Association for Diagnostics & Laboratory Medicine",
    "https://myadlm.org/advocacy-and-outreach/position-statements/2019/direct-to-consumer-laboratory-testing"
  ),
  "lpa-pmc9639807": source(
    "Lipoprotein(a) in atherosclerotic cardiovascular disease and aortic stenosis: a European Atherosclerosis Society consensus statement",
    "European Atherosclerosis Society",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC9639807/"
  ),
  "lpa-pmc7403606": source(
    "2018 AHA/ACC/AACVPR/AAPA/ABC/ACPM/ADA/AGS/ APhA/ASPC/NLA/PCNA Guideline on the Management of Blood Cholesterol: Executive Summary: A Report of the American College of Cardiology/American Heart Association Task Force on Clinical Practice Guidelines",
    "American College of Cardiology and American Heart Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC7403606/"
  ),
  "lpa-j-jacl-2024-03-001": source(
    "Lipoprotein(a) and atherosclerotic cardiovascular disease risk: 2024 focused update of the 2019 NLA scientific statement",
    "National Lipid Association",
    "https://doi.org/10.1016/j.jacl.2024.03.001"
  ),
  "quest-labcorp-home": source("Quest Diagnostics", "Quest Diagnostics", "https://www.questdiagnostics.com/"),
  "quest-labcorp-about-us": source(
    "About us | Quest Diagnostics",
    "Quest Diagnostics",
    "https://www.questdiagnostics.com/our-company/about-us"
  ),
  "quest-labcorp-global-reach": source(
    "Labcorp Global Reach: Locations & Laboratory Services",
    "Labcorp",
    "https://www.labcorp.com/about/our-story/global-reach"
  ),
  "quest-labcorp-home-2": source(
    "Order Lab Tests from Home Without a Doctor's Visit",
    "Labcorp",
    "https://www.ondemand.labcorp.com/"
  ),
  "x402-x402": source(
    "GitHub - x402-foundation/x402: A payments protocol for the internet. Built on HTTP.",
    "x402 Foundation",
    "https://github.com/x402-foundation/x402"
  ),
  "x402-linux-foundation-announces-operational-l": source(
    "Linux Foundation Announces Operational Launch of x402 Foundation to Standardize Internet-Native Payments for AI Agents and Applications – x402",
    "x402 Foundation",
    "https://x402.org/linux-foundation-announces-operational-launch-of-x402-foundation-to-standardize-internet-native-payments-for-ai-agents-and-applications/"
  ),
  "x402-home": source("x402", "x402 Foundation", "https://www.x402.org/"),
  "x402-how-it-works": source(
    "How x402 works - Coinbase Developer Documentation",
    "Coinbase",
    "https://docs.cdp.coinbase.com/x402/core-concepts/how-it-works"
  ),
  "x402-welcome": source(
    "Overview - Coinbase Developer Documentation",
    "Coinbase",
    "https://docs.cdp.coinbase.com/x402/welcome"
  ),
  "mpp-overview": source(
    "What is MPP? Machine-to-machine HTTP 402 payments",
    "MPP (Tempo and Stripe)",
    "https://mpp.dev/overview"
  ),
  "mpp-protocol": source("Protocol overview", "MPP (Tempo and Stripe)", "https://mpp.dev/protocol"),
  "mpp-machine-payments-protocol": source(
    "Introducing the Machine Payments Protocol",
    "Stripe",
    "https://stripe.com/blog/machine-payments-protocol"
  ),
  "quest-physician-about-us": source(
    "About questhealth.com",
    "Quest Diagnostics",
    "https://www.questhealth.com/about-us.html"
  ),
  "quest-physician-home": source(
    "Purchase Your Own Lab Tests & Blood Tests Online",
    "Quest Diagnostics",
    "https://www.questhealth.com/"
  ),
  "guideline-pmc12690187": source(
    "10. Cardiovascular Disease and Risk Management: Standards of Care in Diabetes—2026",
    "American Diabetes Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690187/"
  ),
  "guideline-2019-esc-eas-guidelines-for-management-d": source(
    "2019 ESC/EAS Guidelines for the management of dyslipidaemias",
    "European Society of Cardiology / European Atherosclerosis Society",
    "https://assets.noviams.com/novi-file-uploads/aspc/pdfs_and_documents/Guidelines/2019-ESC_EAS-guidelines-for-management-dyslipidaemias_Lipid-modification-reducecv-risk-59bc2586.pdf"
  ),
  "guideline-pmc11734832": source(
    "Role of apolipoprotein B in the clinical management of cardiovascular risk in adults: An Expert Clinical Consensus from the National Lipid Association",
    "National Lipid Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC11734832/"
  ),
  "guideline-what-is-new-in-the-2025-focused-update-o": source(
    "What is new in the “2025 Focused Update of the 2019 ESC/EAS Guidelines for the management of dyslipidaemias”",
    "European Society of Cardiology / European Atherosclerosis Society",
    "https://www.escardio.org/communities/councils/cardiology-practice/education/cardiopractice/what-is-new-in-the-2025-focused-update-of-the-2019-esc-eas-guidelines-for-the-m/"
  ),
  "guideline-pmc12690178": source(
    "6. Glycemic Goals, Hypoglycemia, and Hyperglycemic Crises: Standards of Care in Diabetes—2026",
    "American Diabetes Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690178/"
  ),
  "guideline-screening-for-prediabetes-and-type-2-dia": source(
    "Recommendation: Prediabetes and Type 2 Diabetes: Screening | United States Preventive Services Taskforce",
    "US Preventive Services Task Force",
    "https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/screening-for-prediabetes-and-type-2-diabetes"
  ),
  "guideline-pmc12690183": source(
    "2. Diagnosis and Classification of Diabetes: Standards of Care in Diabetes—2026",
    "American Diabetes Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690183/"
  ),
  "guideline-pmc12690170": source(
    "3. Prevention or Delay of Diabetes and Associated Comorbidities: Standards of Care in Diabetes—2026",
    "American Diabetes Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690170/"
  ),
  "guideline-pmc4267409": source(
    "Guidelines for the Treatment of Hypothyroidism: Prepared by the American Thyroid Association Task Force on Thyroid Hormone Replacement",
    "American Thyroid Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC4267409/"
  ),
  "guideline-edpc-202026-20unabridged-20final-pdf": source(
    "Early Detection of Prostate Cancer: AUA/SUO Guideline",
    "American Urological Association / Society of Urologic Oncology",
    "https://www.auanet.org/documents/Guidelines/PDF/2026%20Guidelines/EDPC%202026%20Unabridged%20FINAL.pdf"
  ),
  "guideline-prostate-cancer-screening": source(
    "Recommendation: Prostate Cancer: Screening | United States Preventive Services Taskforce",
    "US Preventive Services Task Force",
    "https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/prostate-cancer-screening"
  ),
  "guideline-pmc8344968": source(
    "Sexually Transmitted Infections Treatment Guidelines, 2021",
    "Centers for Disease Control and Prevention",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC8344968/",
    "2026-11-21"
  ),
  "guideline-gender-dysphoria-gender-incongruence": source(
    "Gender Dysphoria/Gender Incongruence Guideline Resources",
    "Endocrine Society",
    "https://www.endocrine.org/clinical-practice-guidelines/gender-dysphoria-gender-incongruence"
  ),
  "guideline-kdigo-2024-ckd-guideline-pdf": source(
    "KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of Chronic Kidney Disease",
    "Kidney Disease: Improving Global Outcomes (KDIGO)",
    "https://kdigo.org/wp-content/uploads/2024/03/KDIGO-2024-CKD-Guideline.pdf"
  ),
  "guideline-pmc12690176": source(
    "11. Chronic Kidney Disease and Risk Management: Standards of Care in Diabetes—2026",
    "American Diabetes Association",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC12690176/"
  ),
  "guideline-kdigo-2026-anemia-in-ckd-guideline-pdf": source(
    "KDIGO 2026 Clinical Practice Guideline for Anemia in Chronic Kidney Disease",
    "Kidney Disease: Improving Global Outcomes (KDIGO)",
    "https://kdigo.org/wp-content/uploads/2026/04/KDIGO-2026-Anemia-in-CKD-Guideline.pdf"
  ),
  "mpp-dev-transports": source(
    "Transports",
    "MPP (Tempo and Stripe)",
    "https://mpp.dev/protocol/transports",
    "2026-11-20"
  ),
  "mpp-dev-tempo-charge": source(
    "Tempo charge",
    "MPP (Tempo and Stripe)",
    "https://mpp.dev/payment-methods/tempo/charge",
    "2026-11-20"
  ),
  "mpp-dev-cli": source("CLI Reference", "MPP (Tempo and Stripe)", "https://mpp.dev/sdk/typescript/cli", "2026-11-20"),
  "mpp-dev-stripe-charge": source(
    "Stripe",
    "MPP (Tempo and Stripe)",
    "https://mpp.dev/payment-methods/stripe/charge",
    "2026-11-25"
  ),
  "stripe-spt": source(
    "Shared payment tokens",
    "Stripe",
    "https://docs.stripe.com/agentic-commerce/concepts/shared-payment-tokens?agent-seller=seller",
    "2026-11-25"
  ),
  "tempo-home": source("Move money at internet speed", "Tempo", "https://tempo.com/", "2026-11-20"),
  "tempo-developers": source("Tempo Docs", "Tempo", "https://tempo.com/developers", "2026-11-20"),
  "bridge-ousd-reserves": source(
    "Open USD (OUSD) | Bridge",
    "Bridge",
    "https://reserves.bridge.xyz/ousd",
    "2026-11-20"
  ),
  "circle-usdc": source(
    "USDC | Powering global finance. Issued by Circle.",
    "Circle",
    "https://www.circle.com/usdc",
    "2026-11-20"
  ),
  "tempo-ousd-guide": source("OUSD on Tempo", "Tempo", "https://tempo.com/developers/docs/guide/ousd", "2026-11-20"),
  "tempo-bridge-layerzero": source(
    "Bridging stablecoins and USDT0 via LayerZero",
    "Tempo",
    "https://tempo.com/developers/docs/guide/bridge-layerzero",
    "2026-11-20"
  ),
  "tempo-pay-fees-in-stablecoins": source(
    "Pay fees in stablecoins",
    "Tempo",
    "https://tempo.com/developers/docs/resources/guides/pay-network-fees-in-stablecoins",
    "2026-11-20"
  ),
  "open-standard-home": source(
    "Open USD (OUSD) Stablecoin | Open Standard",
    "Open Standard",
    "https://joinopenstandard.com/",
    "2026-11-20"
  ),
  "open-standard-introducing-open-usd": source(
    "Introducing Open USD (OUSD) | Open Standard",
    "Open Standard",
    "https://joinopenstandard.com/blog/introducing-open-usd",
    "2026-11-20"
  ),
  "federal-reserve-stablecoin-markets": source(
    "Primary and Secondary Markets for Stablecoins",
    "Board of Governors of the Federal Reserve System",
    "https://www.federalreserve.gov/econres/notes/feds-notes/primary-and-secondary-markets-for-stablecoins-20240223.html",
    "2026-11-20"
  ),
  "base-docs-home": source("Base", "Base", "https://docs.base.org/get-started/base", "2026-11-20"),
  "medlineplus-liver-function-tests": source(
    "Liver Function Tests",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/liver-function-tests/",
    "2026-11-20"
  ),
  "medlineplus-alt-blood-test": source(
    "ALT Blood Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/alt-blood-test/",
    "2026-11-20"
  ),
  "medlineplus-ast-test": source(
    "AST Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/ast-test/",
    "2026-11-20"
  ),
  "medlineplus-ggt-test": source(
    "Gamma-glutamyl Transferase (GGT) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/gamma-glutamyl-transferase-ggt-test/",
    "2026-11-20"
  ),
  "medlineplus-tsh-test": source(
    "TSH (Thyroid-stimulating hormone) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/",
    "2026-11-20"
  ),
  "medlineplus-thyroxine-t4-test": source(
    "Thyroxine (T4) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/thyroxine-t4-test/",
    "2026-11-20"
  ),
  "medlineplus-cholesterol-levels": source(
    "Cholesterol Levels",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/cholesterol-levels/",
    "2026-11-24"
  ),
  "medlineplus-complete-blood-count-cbc": source(
    "Complete Blood Count (CBC)",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/complete-blood-count-cbc/",
    "2026-11-20"
  ),
  "medlineplus-comprehensive-metabolic-panel-cmp": source(
    "Comprehensive Metabolic Panel (CMP)",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/comprehensive-metabolic-panel-cmp/",
    "2026-11-20"
  ),
  "medlineplus-basic-metabolic-panel-bmp": source(
    "Basic Metabolic Panel (BMP)",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/basic-metabolic-panel-bmp/",
    "2026-11-20"
  ),
  "labcorp-ondemand-tsh-test": source(
    "Quick TSH Blood Test Results with Labcorp OnDemand",
    "Labcorp OnDemand",
    "https://www.ondemand.labcorp.com/lab-tests/thyroid-stimulating-hormone-tsh-test",
    "2026-11-20"
  ),
  "goodlabs-thyroid-stimulating-hormone-tsh": source(
    "Thyroid Stimulating Hormone (TSH)",
    "Goodlabs",
    "https://goodlabs.com/tests/thyroid-stimulating-hormone-tsh",
    "2026-11-20"
  ),
  "medlineplus-psa-test": source(
    "Prostate-Specific Antigen (PSA) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/prostate-specific-antigen-psa-test/",
    "2026-11-20"
  ),
  "medlineplus-crp-test": source(
    "C-Reactive Protein (CRP) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/c-reactive-protein-crp-test/",
    "2026-11-20"
  ),
  "medlineplus-ferritin-blood-test": source(
    "Ferritin Blood Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/ferritin-blood-test/",
    "2026-11-20"
  ),
  "medlineplus-iron-tests": source(
    "Iron Tests",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/iron-tests/",
    "2026-11-20"
  ),
  "medlineplus-testosterone-levels-test": source(
    "Testosterone Levels Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/testosterone-levels-test/",
    "2026-11-20"
  ),
  "medlineplus-hba1c-test": source(
    "Hemoglobin A1C (HbA1c) Test",
    "MedlinePlus",
    "https://medlineplus.gov/lab-tests/hemoglobin-a1c-hba1c-test/",
    "2026-11-20"
  ),
  "justlabs-catalog-csv": source(
    "JustLabs catalog CSV feed",
    "JustLabs",
    "https://justlabs.health/api/public/v1/catalog.csv",
    "2026-11-20"
  ),
  "justlabs-faq": source(
    "Frequently Asked Questions | JustLabs",
    "JustLabs",
    "https://justlabs.health/faq",
    "2026-11-20"
  ),
  "justlabs-lab-test-pricing": source(
    "Lab Test Prices | Affordable Blood Work | JustLabs",
    "JustLabs",
    "https://justlabs.health/lab-test-pricing",
    "2026-11-20"
  ),
  "justlabs-how-it-works": source(
    "How JustLabs Works | Order Lab Tests in 5 Easy Steps",
    "JustLabs",
    "https://justlabs.health/how-it-works",
    "2026-11-20"
  ),
  "walkinlab-home": source(
    "Order Any Lab Test or Blood Tests Online",
    "Walk-In Lab",
    "https://www.walkinlab.com/",
    "2026-11-20"
  ),
  "walkinlab-faq": source("Frequently Asked Questions", "Walk-In Lab", "https://www.walkinlab.com/faq", "2026-11-20"),
  "walkinlab-how-it-works": source(
    "How It Works: It's Easy to Order Lab Tests Online",
    "Walk-In Lab",
    "https://www.walkinlab.com/how-it-works",
    "2026-11-20"
  ),
  "walkinlab-apolipoprotein-b": source(
    "Buy Apolipoprotein B Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/apolipoprotein-b-blood-test",
    "2026-11-20"
  ),
  "walkinlab-lipoprotein-a": source(
    "Buy Lipoprotein (a) Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/lipoprotein-a-blood-test",
    "2026-11-20"
  ),
  "walkinlab-lipid-panel": source(
    "Buy Lipid Profile Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/lipid-panel-blood-test",
    "2026-11-20"
  ),
  "walkinlab-cmp": source(
    "Buy Comprehensive Metabolic Panel (CMP-14) with eGFR Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/complete-comprehensive-metabolic-panel-cmp-14-blood-test",
    "2026-12-04"
  ),
  "walkinlab-hemoglobin-a1c": source(
    "Buy Hemoglobin A1c Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/hemoglobin-hb-a1c-blood-test",
    "2026-12-04"
  ),
  "walkinlab-cbc": source(
    "Buy CBC: Complete Blood Count with Differential and Platelets",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/complete-blood-count-cbc-with-differential-platelets-blood-test",
    "2026-11-20"
  ),
  "walkinlab-tsh": source(
    "Buy Thyroid-stimulating Hormone (TSH) Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/thyroid-stimulating-hormone-tsh-blood-test",
    "2026-11-20"
  ),
  "walkinlab-testosterone-total": source(
    "Buy Testosterone Total Serum Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/testosterone-total-serum-test",
    "2026-11-20"
  ),
  "walkinlab-vitamin-d": source(
    "Buy Vitamin D 25-Hydroxy Blood Test",
    "Walk-In Lab",
    "https://www.walkinlab.com/products/view/vitamin-d25-hydroxy-blood-test",
    "2026-11-20"
  ),
  "ultalabtests-home": source(
    "Ulta Lab Tests | Get Blood Tests Near You | Order Online Today & Save",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/",
    "2026-11-20"
  ),
  "ultalabtests-how-it-works": source(
    "Learn How It Works",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/how-it-works",
    "2026-11-20"
  ),
  "ultalabtests-faq": source("FAQ", "Ulta Lab Tests", "https://www.ultalabtests.com/faq", "2026-11-20"),
  "ultalabtests-about": source("Learn About Us", "Ulta Lab Tests", "https://www.ultalabtests.com/about", "2026-11-20"),
  "ultalabtests-early-black-friday": source(
    "Early Black Friday Quest Lab Test Deals — Save 22% to 50%",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/testing/weekly-promotions/560637",
    "2026-11-20"
  ),
  "ultalabtests-apob": source(
    "Apolipoprotein B (ApoB) Blood Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/apolipoprotein-b-test",
    "2026-11-20"
  ),
  "ultalabtests-lpa": source(
    "Lipoprotein(a) [Lp(a)] Blood Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/lipoprotein-a-test",
    "2026-11-20"
  ),
  "ultalabtests-lipid-panel": source(
    "Lipid Panel (Cholesterol Test)",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/lipid-panel-test",
    "2026-11-20"
  ),
  "ultalabtests-cmp": source(
    "Comprehensive Metabolic Panel (CMP) Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/comprehensive-metabolic-panel-test-cmp",
    "2026-11-20"
  ),
  "ultalabtests-cbc": source(
    "Complete Blood Count (CBC) with Differential and Platelets",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/complete-blood-count-with-differential-and-platelets-cbc-test",
    "2026-11-20"
  ),
  "ultalabtests-a1c": source(
    "Hemoglobin A1c (HbA1c) Blood Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/a1c-test",
    "2026-11-20"
  ),
  "ultalabtests-tsh": source(
    "Thyroid-Stimulating Hormone (TSH) Blood Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/tsh-test",
    "2026-11-20"
  ),
  "ultalabtests-testosterone": source(
    "Testosterone, Total Blood Test for Adult Men",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/testosterone-total-male-test-adult-only",
    "2026-11-20"
  ),
  "ultalabtests-vitamin-d": source(
    "Vitamin D, 25-Hydroxy (25-OH D) Total Blood Test",
    "Ulta Lab Tests",
    "https://www.ultalabtests.com/test/vitamin-d-25-hydroxy-total-test",
    "2026-11-20"
  ),
  "superpower-home": source("Superpower", "Superpower", "https://superpower.com/", "2026-11-20"),
  "superpower-faqs": source("Membership FAQs", "Superpower", "https://superpower.com/faqs", "2026-11-20"),
  "superpower-how-it-works": source(
    "How Superpower works",
    "Superpower",
    "https://superpower.com/how-it-works",
    "2026-11-20"
  ),
  "superpower-llms": source(
    "Superpower LLM master context",
    "Superpower",
    "https://superpower.com/llms.txt",
    "2026-11-20"
  ),
  "superpower-baseline-blood-panel": source(
    "Superpower Blood Panel: 100+ Biomarkers Tested",
    "Superpower",
    "https://superpower.com/marketplace/products/baseline-blood-panel",
    "2026-11-20"
  ),
  "superpower-lipoprotein-a": source(
    "Lipoprotein (a) Add-on: Know Your Genetic Heart Risk",
    "Superpower",
    "https://superpower.com/marketplace/products/lipoprotein-a",
    "2026-11-20"
  ),
  "ownyourlabs-faq": source("FAQ", "Own Your Labs", "https://ownyourlabs.com/faq", "2026-11-20"),
  "ownyourlabs-apolipoprotein-b": source(
    "Apolipoprotein B",
    "Own Your Labs",
    "https://ownyourlabs.com/test/053fa95b-6263-4f4c-8780-0ee4ca08a284",
    "2026-12-04"
  ),
  "ownyourlabs-lipoprotein-a": source(
    "Lipoprotein(a)",
    "Own Your Labs",
    "https://ownyourlabs.com/test/667ec387-dcbf-44f2-971a-1f2a8f6117b1",
    "2026-12-04"
  ),
  "ownyourlabs-tsh": source(
    "TSH",
    "Own Your Labs",
    "https://ownyourlabs.com/test/a97c6db3-f2cd-476f-91bd-99ec36b3cc65",
    "2026-12-04"
  ),
  "ownyourlabs-hemoglobin-a1c": source(
    "Hemoglobin A1c",
    "Own Your Labs",
    "https://ownyourlabs.com/test/3a5d7e9e-aa62-4d5a-a8b4-ff60c692e312",
    "2026-12-04"
  ),
  "ownyourlabs-lipid-panel": source(
    "Lipid Panel",
    "Own Your Labs",
    "https://ownyourlabs.com/test/33ffd11e-64ae-44bc-9be1-3b22ebb43474",
    "2026-12-04"
  ),
  "ownyourlabs-comprehensive-metabolic-panel": source(
    "Comprehensive Metabolic Panel (14)",
    "Own Your Labs",
    "https://ownyourlabs.com/test/0ff7bca6-cfbc-49d9-bc93-40f6f7059dec",
    "2026-12-04"
  ),
  "justlabs-blood-test-price-index": source(
    "Blood Test Price Index 2026: All-In Online Lab Prices",
    "JustLabs",
    "https://justlabs.health/research/blood-test-price-index",
    "2026-11-20"
  ),
  "homa-matthews-1985": source(
    "Homeostasis model assessment: insulin resistance and beta-cell function from fasting plasma glucose and insulin concentrations in man",
    "Diabetologia (Matthews et al., 1985)",
    "https://pubmed.ncbi.nlm.nih.gov/3899825/",
    "2026-11-24"
  ),
  "homa-wallace-2004": source(
    "Use and abuse of HOMA modeling",
    "Diabetes Care (Wallace, Levy and Matthews, 2004)",
    "https://pubmed.ncbi.nlm.nih.gov/15161807/",
    "2026-11-24"
  ),
  "homa-gayoso-diz-2013": source(
    "Insulin resistance (HOMA-IR) cut-off values and the metabolic syndrome in a general adult population: effect of gender and age: EPIRCE cross-sectional study",
    "BMC Endocrine Disorders (Gayoso-Diz et al., 2013)",
    "https://pubmed.ncbi.nlm.nih.gov/24131857/",
    "2026-11-24"
  ),
  "phenoage-levine-2018": source(
    "An epigenetic biomarker of aging for lifespan and healthspan",
    "Aging (Levine et al., 2018)",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC5940111/",
    "2026-11-24"
  ),
  "phenoage-liu-2018": source(
    "A new aging measure captures morbidity and mortality risk across diverse subpopulations from NHANES IV: A cohort study",
    "PLOS Medicine (Liu et al., 2018)",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC6312200/",
    "2026-11-24"
  ),
  "fib4-sterling-2006": source(
    "Development of a simple noninvasive index to predict significant fibrosis in patients with HIV/HCV coinfection",
    "Hepatology (Sterling et al., 2006)",
    "https://pubmed.ncbi.nlm.nih.gov/16729309/",
    "2026-11-24"
  ),
  "fib4-shah-2009": source(
    "Comparison of noninvasive markers of fibrosis in patients with nonalcoholic fatty liver disease",
    "Clinical Gastroenterology and Hepatology (Shah et al., 2009)",
    "https://pubmed.ncbi.nlm.nih.gov/19523535/",
    "2026-11-24"
  ),
  "fib4-mcpherson-2017": source(
    "Age as a Confounding Factor for the Accurate Non-Invasive Diagnosis of Advanced NAFLD Fibrosis",
    "American Journal of Gastroenterology (McPherson et al., 2017)",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC5418560/",
    "2026-11-24"
  ),
  "ldl-sampson-2020": source(
    "A New Equation for Calculation of Low-Density Lipoprotein Cholesterol in Patients With Normolipidemia and/or Hypertriglyceridemia",
    "JAMA Cardiology (Sampson et al., 2020)",
    "https://pmc.ncbi.nlm.nih.gov/articles/PMC7240357/",
    "2026-11-24"
  )
} as const satisfies Record<string, Source>

export type SourceId = keyof typeof SOURCES
