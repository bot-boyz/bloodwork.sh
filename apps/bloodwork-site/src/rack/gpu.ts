// The rack's WebGPU renderer (vgpu): the fluid compute pass, then the glyph fragment pass onto a transparent canvas.
// Callers write the scene (vessels, drops, pool) into the arrays it hands back and call render() once a frame; all
// lengths are CSS px. Loaded with import() from an effect, so neither the server nor a browser without WebGPU pulls it.

import type { Frame, FrameComputePass, Texture } from "vgpu"
import { compute, effect, frame, init, sampler, storage, surface, texture } from "vgpu"
import fluidShader from "./fluid.wgsl"
import glyphShader from "./glyphs.wgsl"
import { MAX_DROPS, MAX_VESSELS, POOL_COLUMNS, RAMP, VESSEL_BASE } from "./layout"

const COLUMNS = 16

export type Renderer = {
  // vec4 rows: see glyphs.wgsl for the layout. render() fills rows 0 and 1 (counts, time, cell, dpr).
  readonly scene: Float32Array
  // x, y, life (0..1), ramp glyph per drop.
  readonly drops: Float32Array
  // Pool height in cells per column of the floor.
  readonly pool: Float32Array
  render(input: {
    vessels: number
    drops: number
    poolColumns: number
    time: number
    dt: number
    cellWidth: number
    cellHeight: number
    fontSize: number
  }): void
  readonly lost: Promise<unknown>
  dispose(): void
}

/**
 * Starts the rack's WebGPU renderer on `canvas`. Its glyph atlas is the ramp drawn in Plex Mono at the cell's device
 * size, baseline where the page's text puts it (Plex Mono's ascent is 1.025em in a 1.2em line, so 0.975em down),
 * rebuilt whenever the cell size changes.
 */
export const startRenderer = async (canvas: HTMLCanvasElement): Promise<Renderer> => {
  const gpu = await init()
  const target = surface(gpu, canvas, { dpr: [1, 2], clearColor: [0, 0, 0, 0] })

  const scene = new Float32Array((VESSEL_BASE + MAX_VESSELS * 4) * 4)
  const drops = new Float32Array(MAX_DROPS * 4)
  const pool = new Float32Array(POOL_COLUMNS)
  const sceneBuffer = storage(gpu, scene.byteLength, "read")
  const fluidBuffer = storage(gpu, MAX_VESSELS * COLUMNS * 8)
  const dropBuffer = storage(gpu, drops.byteLength, "read")
  const poolBuffer = storage(gpu, pool.byteLength, "read")
  fluidBuffer.write(new Float32Array(MAX_VESSELS * COLUMNS * 2))

  const linear = sampler(gpu, { minFilter: "linear", magFilter: "linear" })
  const fluid = compute(gpu, fluidShader, { label: "rack-fluid", set: { scene: sceneBuffer, fluid: fluidBuffer } })

  const glyphs = effect(gpu, glyphShader, {
    label: "rack-glyphs",
    set: { scene: sceneBuffer, fluid: fluidBuffer, drops: dropBuffer, pool: poolBuffer, samp: linear }
  })

  await fluid.compile()

  const atlasCanvas = document.createElement("canvas")
  let atlas: Texture | undefined
  let atlasKey = ""

  const buildAtlas = (cellWidth: number, cellHeight: number, fontSize: number, dpr: number) => {
    const key = `${cellWidth}:${cellHeight}:${fontSize}:${dpr}`

    if (key === atlasKey) return
    atlasKey = key
    const w = Math.max(1, Math.round(cellWidth * dpr))
    const h = Math.max(1, Math.round(cellHeight * dpr))
    atlasCanvas.width = w * RAMP.length
    atlasCanvas.height = h
    const ctx = atlasCanvas.getContext("2d")

    if (!ctx) return
    ctx.clearRect(0, 0, atlasCanvas.width, h)
    ctx.fillStyle = "#fff"
    ctx.font = `${fontSize * dpr}px "IBM Plex Mono", ui-monospace, monospace`
    ctx.textAlign = "center"
    ctx.textBaseline = "alphabetic"

    for (let i = 0; i < RAMP.length; i++) ctx.fillText(RAMP.charAt(i), (i + 0.5) * w, (h * 0.975) / 1.2)

    const next = texture(gpu, {
      kind: "2d",
      size: [atlasCanvas.width, h],
      format: "rgba8unorm",
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label: "rack-atlas"
    })

    gpu.gpu.queue.copyExternalImageToTexture({ source: atlasCanvas }, { texture: next.gpu, premultipliedAlpha: true }, [
      atlasCanvas.width,
      h
    ])
    glyphs.set({ atlas: next })
    atlas?.destroy()
    atlas = next
  }

  let vessels = 0
  const step = (pass: FrameComputePass) => pass.dispatch(fluid, vessels)

  const encode = (f: Frame) => {
    f.computePass(step)
    f.pass(target, glyphs)
  }

  return {
    scene,
    drops,
    pool,
    lost: gpu.lost,
    render: (input) => {
      const dpr = target.dpr
      buildAtlas(input.cellWidth, input.cellHeight, input.fontSize, dpr)
      scene[0] = input.vessels
      scene[1] = input.drops
      scene[2] = input.poolColumns
      scene[3] = input.time
      scene[4] = input.cellWidth
      scene[5] = input.cellHeight
      scene[6] = RAMP.length
      scene[7] = dpr
      scene[12] = input.dt
      sceneBuffer.write(scene)

      if (input.drops > 0) dropBuffer.write(drops)

      if (input.poolColumns > 0) poolBuffer.write(pool)
      vessels = input.vessels
      frame(gpu, encode)
    },
    dispose: () => {
      fluid.dispose()
      glyphs.dispose()
      atlas?.destroy()
      target.dispose()
      gpu.dispose()
    }
  }
}
