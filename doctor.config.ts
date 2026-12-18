import type { ReactDoctorConfig } from "react-doctor/api"
import { REACT_DOCTOR_OFF } from "./oxlint.config.ts"

// React Doctor's CLI (the pre-commit hook's staged scan, `react-doctor`): the rules oxlint.config.ts leaves out, and
// its server-render rules off where nothing is server-rendered. The mock ChatGPT host is a client-only bundle, whose
// own doctor.config.ts turns them off for all of it (an override's globs are relative to the project scanned, so
// `src/**` here would take in bloodwork-site, which is server-rendered).
export const CLIENT_ONLY = [
  "react-doctor/no-unguarded-browser-global-at-module-scope",
  "react-doctor/no-unguarded-browser-global-in-render-or-hook-init",
  "react-doctor/no-locale-format-in-render",
  "react-doctor/no-prevent-default"
]

export default {
  rules: REACT_DOCTOR_OFF,
  ignore: {
    // bloodwork-site's vendored and generated files, which bun fmt and oxlint skip too.
    files: ["src/mdxcn/**", "src/routeTree.gen.ts", "src/lib/cn-tables.ts", "src/figures/hairline/kernel.js"],
    overrides: [{ files: ["src/widget/**"], rules: CLIENT_ONLY }]
  }
} satisfies ReactDoctorConfig
