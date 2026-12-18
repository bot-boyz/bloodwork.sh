// A soft glimm sweep (an iridescent band, oxblood to arterial) across the setup prompt when it's copied. glimm is
// imported when a pointer or focus first comes near the prompt, so it costs nothing until then; its canvas is added
// to the box then, once, shown only while a sweep runs. Under reduced motion nothing loads or plays; without WebGL
// nothing plays.
type Glimm = typeof import("./glimm")

type Shader = NonNullable<ReturnType<Glimm["createShader"]>>

let glimm: Promise<Glimm> | undefined

const boxes = new WeakMap<HTMLElement, { shader: Shader; canvas: HTMLCanvasElement; cancel?: () => void }>()

// Toned down for a dark page and a small box: dimmer colour, a lower peak, a calm band.
const SWEEP = { sweepMs: 1100, outroMs: 260, brightness: 0.55, peakAlpha: 0.6, waveAmount: 0.4, rippleAmount: 0.5 }

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Loads glimm and adds the box's canvas, so a copy that follows plays from its first frame (without WebGL, nothing). */
export const primeSweep = async (root: HTMLElement, _content?: HTMLElement) => {
  if (reduced()) return
  glimm ??= import("./glimm")
  const { accentPair, createShader } = await glimm
  let box = boxes.get(root)

  if (!box) {
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    canvas.className = "pointer-events-none absolute inset-0 h-full w-full"
    canvas.style.display = "none"
    const shader = createShader({ canvas, palette: accentPair("#760714", "#ff4549"), brightness: 0.55 })

    if (!shader) return
    root.append(canvas)
    box = { canvas, shader }
    boxes.set(root, box)
  }

  return box
}

export const sweep = async (root: HTMLElement, content?: HTMLElement) => {
  const box = await primeSweep(root, content)

  if (!box || !glimm) return
  const { playSweep } = await glimm
  box.cancel?.()
  box.canvas.style.display = "block"
  const run = playSweep(box.shader, SWEEP)
  box.cancel = run.cancel

  void run.done.then(() => {
    if (box.cancel === run.cancel) box.canvas.style.display = "none"
  })
}
