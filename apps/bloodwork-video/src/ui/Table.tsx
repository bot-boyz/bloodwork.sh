import type { ReactNode } from "react"
import { C, MONO } from "../brand"

// A mono table with hairline rows, as the site's GraphTable draws one (bloodwork-site's mdxcn/graph-table.tsx).
export const Table = ({
  headers,
  rows,
  align,
  size = 22
}: {
  headers: readonly string[]
  rows: readonly { readonly key: string; readonly cells: readonly ReactNode[] }[]
  align?: readonly ("left" | "right")[]
  size?: number
}) => (
  <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: MONO, fontSize: size }}>
    <thead>
      <tr>
        {headers.map((header, i) => (
          <th
            key={header}
            style={{
              textAlign: align?.[i] ?? "left",
              fontWeight: 400,
              color: C.ash,
              padding: i === 0 ? "0 0 12px" : "0 0 12px 24px",
              borderBottom: `1px solid ${C.vein}`
            }}
          >
            {header}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((row) => (
        <tr key={row.key}>
          {row.cells.map((cell, i) => (
            <td
              key={headers[i]}
              style={{
                textAlign: align?.[i] ?? "left",
                padding: i === 0 ? "12px 0" : "12px 0 12px 24px",
                borderBottom: `1px solid ${C.vein}`,
                color: C.bone
              }}
            >
              {cell}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
)
