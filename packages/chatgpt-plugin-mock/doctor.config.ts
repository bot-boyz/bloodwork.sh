import type { ReactDoctorConfig } from "react-doctor/api"
import root, { CLIENT_ONLY } from "../../doctor.config.ts"

// The mock ChatGPT host is a client-only bundle: the root's rules, and React Doctor's server-render rules off. A scan
// from the repo root layers this onto the root config; a scan of this directory alone reads only this file.
export default {
  ...root,
  ignore: { overrides: [{ files: ["src/**"], rules: CLIENT_ONLY }] }
} satisfies ReactDoctorConfig
