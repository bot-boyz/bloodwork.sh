import { Img } from "remotion"
import wordmark from "../../../bloodwork-site/public/brand/wordmark.svg"

// The site's wordmark (bone, with the blood drop), at `height` px.
export const Wordmark = ({ height }: { height: number }) => (
  <Img src={wordmark} style={{ height, width: "auto", display: "block" }} />
)
