// The rack's one fragment pass: every pixel finds its character cell (inside a vessel, in the spill pool along the
// floor, or under a falling drop), shades that cell's luminance from the fluid surface, and draws the glyph of that
// luminance from the ramp " .:;+*#%@" (a Plex Mono atlas) coloured from oxblood through clot to arterial. The canvas
// is transparent everywhere else; the glass, caps and labels are crisp text above it.

const COLUMNS: u32 = 16u;
const VESSEL_BASE: u32 = 4u;
const MAX_VESSELS: u32 = 12u;

// scene[0]: vessel slots, falling drops, pool columns, seconds.
// scene[1]: cell width and height, glyphs in the atlas, device pixel ratio.
// scene[2]: pointer x, y, its strength (0..1), the pool's floor y.
// Lengths are CSS px.
// Per vessel, 4 vec4s from VESSEL_BASE:
//   a: interior origin x, y (bottom-left of the taper row, unrotated), rotation (radians), level (0..1)
//   b: interior columns, interior rows, pivot x, pivot y
//   c: selected (0/1), opacity, rest tilt (rows across, read by the fluid pass), -
//   d: active (0/1), slosh impulse (the fluid pass), -, -
@group(0) @binding(0) var<storage, read> scene: array<vec4f>;
@group(0) @binding(1) var<storage, read> fluid: array<vec2f>;
@group(0) @binding(2) var<storage, read> drops: array<vec4f>;
@group(0) @binding(3) var<storage, read> pool: array<f32>;
@group(0) @binding(4) var atlas: texture_2d<f32>;
@group(0) @binding(5) var samp: sampler;

const OXBLOOD = vec3f(0.2157, 0.0157, 0.0314);
const CLOT = vec3f(0.4627, 0.0275, 0.0784);
const BLOOD = vec3f(0.8745, 0.1255, 0.1804);
const ARTERIAL = vec3f(1.0, 0.2706, 0.2863);

fn hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn ramp(heat: f32) -> vec3f {
  let h = clamp(heat, 0.0, 1.0);
  if (h < 0.4) { return mix(OXBLOOD, CLOT, h / 0.4); }
  if (h < 0.75) { return mix(CLOT, BLOOD, (h - 0.4) / 0.35); }
  return mix(BLOOD, ARTERIAL, (h - 0.75) / 0.25);
}

// Coverage of ramp glyph `g` at (fx, fy) within its cell, both 0..1 from the top-left. The atlas is one row of cells.
fn glyph(g: f32, f: vec2f) -> f32 {
  let q = clamp(f, vec2f(0.0), vec2f(1.0));
  return textureSampleLevel(atlas, samp, vec2f((g + q.x) / scene[1].z, q.y), 0.0).a;
}

fn glow(cellCenter: vec2f) -> f32 {
  let pointer = scene[2];
  let reach = scene[1].y * 4.0;
  let d = distance(cellCenter, pointer.xy) / reach;
  return pointer.z * exp(-d * d);
}

fn over(dst: vec4f, color: vec3f, a: f32) -> vec4f {
  return vec4f(color * a + dst.rgb * (1.0 - a), a + dst.a * (1.0 - a));
}

@fragment
fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let header = scene[0];
  let cell = scene[1].xy;
  let time = header.w;
  let px = position.xy / scene[1].w;
  var out = vec4f(0.0);

  let vessels = min(u32(header.x), MAX_VESSELS);
  for (var v = 0u; v < vessels; v++) {
    let base = VESSEL_BASE + v * 4u;
    let d = scene[base + 3u];
    if (d.x < 0.5) { continue; }
    let a = scene[base];
    let b = scene[base + 1u];
    let c = scene[base + 2u];

    // Into the vessel's own frame: undo its rotation about the pivot.
    let s = sin(-a.z);
    let k = cos(-a.z);
    let rel = px - b.zw;
    let local = vec2f(rel.x * k - rel.y * s, rel.x * s + rel.y * k) + b.zw;
    let lx = (local.x - a.x) / cell.x;
    let ly = (a.y - local.y) / cell.y;
    if (lx < 0.0 || ly < 0.0 || lx >= b.x || ly >= b.y) { continue; }
    let col = floor(lx);
    let row = floor(ly);
    if (row < 0.5 && (col < 0.5 || col > b.x - 1.5)) { continue; }

    // The surface over this cell's centre: the level, the wave, and the lean of a rotated vessel.
    let sx = clamp((col + 0.5) / b.x * f32(COLUMNS) - 0.5, 0.0, f32(COLUMNS) - 1.0);
    let i0 = u32(floor(sx));
    let i1 = min(i0 + 1u, COLUMNS - 1u);
    let wave = mix(fluid[v * COLUMNS + i0].x, fluid[v * COLUMNS + i1].x, fract(sx));
    let lean = (col + 0.5 - b.x * 0.5) * tan(clamp(a.z, -1.2, 1.2)) * cell.x / cell.y;
    let surface = a.w * b.y + wave * min(a.w * 4.0, 1.0) + lean;
    let fill = clamp(surface - row, 0.0, 1.0);
    if (fill <= 0.0) { continue; }

    let depth = clamp((surface - row - 0.5) / max(surface, 1.0), 0.0, 1.0);
    // Slow swirls rising through the blood, and the odd bright bubble rising faster.
    let n = noise(vec2f(col * 0.9 + f32(v) * 9.3, row * 0.7 - time * 0.9));
    let flick = smoothstep(0.72, 0.95, noise(vec2f(col * 2.3 + f32(v) * 3.7, row * 1.9 - time * 3.2)));
    let worldCenter = b.zw + vec2f(
      (a.x + (col + 0.5) * cell.x - b.z) * k + (a.y - (row + 0.5) * cell.y - b.w) * s,
      -(a.x + (col + 0.5) * cell.x - b.z) * s + (a.y - (row + 0.5) * cell.y - b.w) * k
    );
    let boost = glow(worldCenter);
    var lum = 0.88 + 0.3 * (n - 0.5) + 0.3 * flick - 0.5 * depth + select(-0.06, 0.06, c.x > 0.5);
    if (surface - row < 1.6) { lum += 0.12; }
    lum = max(lum, 0.46) + 0.45 * boost;
    if (fill < 1.0) { lum = min(lum, 0.12 + 0.8 * fill); }
    lum = clamp(lum, 0.08, 1.0);
    let g = clamp(round(lum * 8.0), 1.0, 8.0);
    let f = vec2f(fract(lx), 1.0 - fract(ly));
    let cover = glyph(g, f) * c.y;
    out = over(out, ramp(lum + 0.4 * boost), cover);
  }

  // The spill pool: world cells along the floor.
  let poolCols = u32(header.z);
  let floorY = scene[2].w;
  if (poolCols > 0u && px.y < floorY) {
    let col = floor(px.x / cell.x);
    let up = (floorY - px.y) / cell.y;
    let row = floor(up);
    if (row < 3.0 && col >= 0.0 && u32(col) < poolCols) {
      let height = pool[u32(col)];
      let fill = clamp(height - row, 0.0, 1.0);
      if (fill > 0.0) {
        let n = noise(vec2f(col * 1.3 + time * 0.9, row * 1.7));
        var lum = 0.58 + 0.25 * n - 0.15 * row;
        if (fill < 1.0) { lum = min(lum, 0.12 + 0.8 * fill); }
        let g = clamp(round(lum * 8.0), 1.0, 8.0);
        out = over(out, ramp(lum), glyph(g, vec2f(fract(px.x / cell.x), 1.0 - fract(up))));
      }
    }
  }

  // Falling drops: one glyph each, fading with its life.
  let count = u32(header.y);
  for (var i = 0u; i < count; i++) {
    let p = drops[i];
    if (p.z <= 0.0) { continue; }
    let f = (px - p.xy) / cell + vec2f(0.5);
    if (f.x < 0.0 || f.y < 0.0 || f.x >= 1.0 || f.y >= 1.0) { continue; }
    out = over(out, ramp(0.55 + 0.45 * p.z), glyph(p.w, f) * min(p.z * 1.5, 1.0));
  }

  return out;
}
