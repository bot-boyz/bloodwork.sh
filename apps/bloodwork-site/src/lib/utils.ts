import { createCn } from "cn/engine"
import tables from "./cn-tables"

// `cn` over the merge tables for the classes the site uses, which cn's Vite plugin writes (vite.config.ts).
export const cn = createCn(tables)
