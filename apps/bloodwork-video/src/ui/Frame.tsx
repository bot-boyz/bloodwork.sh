import type { CSSProperties, ReactNode } from "react"
import { C, MONO } from "../brand"

const dash = `repeating-linear-gradient(to right, ${C.vein} 0 2px, transparent 2px 7px)`

const dashY = `repeating-linear-gradient(to bottom, ${C.vein} 0 2px, transparent 2px 7px)`

const corner = (surface: string, place: CSSProperties): CSSProperties => ({
  position: "absolute",
  width: 22,
  height: 22,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontFamily: MONO,
  fontSize: 20,
  lineHeight: 1,
  color: C.vein,
  background: surface,
  ...place
})

// mdxcn's graph frame as the site draws it (apps/bloodwork-site/src/mdxcn/ui/graph-frame.tsx): a dashed vein border,
// a `+` at each corner, and the title on the top edge in brackets, upper case, arterial.
export const Frame = ({
  title,
  surface = C.void,
  style,
  children
}: {
  title?: ReactNode
  surface?: string
  style?: CSSProperties
  children: ReactNode
}) => (
  <div
    style={{
      position: "relative",
      background: surface,
      backgroundImage: `${dash}, ${dashY}, ${dash}, ${dashY}`,
      backgroundRepeat: "repeat-x, repeat-y, repeat-x, repeat-y",
      backgroundPosition: "0 0, 100% 0, 0 100%, 0 0",
      backgroundSize: "100% 1px, 1px 100%, 100% 1px, 1px 100%",
      ...style
    }}
  >
    <span style={corner(surface, { top: -11, left: -11 })}>+</span>
    <span style={corner(surface, { top: -11, right: -11 })}>+</span>
    <span style={corner(surface, { bottom: -11, left: -11 })}>+</span>
    <span style={corner(surface, { bottom: -11, right: -11 })}>+</span>
    {title ? (
      <span
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          translate: "-50% -50%",
          padding: "0 14px",
          background: surface,
          fontFamily: MONO,
          fontSize: 20,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
          color: C.arterial,
          zIndex: 1
        }}
      >
        [ {title} ]
      </span>
    ) : null}
    {children}
  </div>
)
