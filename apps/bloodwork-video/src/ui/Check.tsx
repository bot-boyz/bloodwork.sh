// A tick drawn as a stroke in `color`, `size` px square: Plex's ✓ reads as a root sign at these sizes.
export const Check = ({ size, color }: { size: number; color: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" style={{ display: "block" }}>
    <path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke={color} strokeWidth={2} strokeLinecap="square" />
  </svg>
)
