import { C, MONO } from "../brand"

// A row of mono tags in hairline boxes, as the site's client chips are drawn.
export const Chips = ({ items }: { items: readonly string[] }) => (
  <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
    {items.map((item) => (
      <span
        key={item}
        style={{
          padding: "4px 12px",
          border: `1px solid ${C.vein}`,
          background: C.crypt,
          fontFamily: MONO,
          fontSize: 20,
          color: C.bone
        }}
      >
        {item}
      </span>
    ))}
  </div>
)
