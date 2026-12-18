// The blood's surface: one workgroup per vessel, one invocation per column of a 1D height field. Each column is a
// damped spring toward the tilted rest surface, coupled to its neighbours like a wave, so a tilt leans the surface
// and a knock sends a slosh across it. Heights are in interior rows, relative to the vessel's level.

const COLUMNS: u32 = 16u;
const VESSEL_BASE: u32 = 4u;
const SUBSTEPS: i32 = 4;

// scene[0].w: seconds; scene[3].x: seconds since the last step. Per vessel (4 vec4s from VESSEL_BASE): .c.z the surface's rest drop across
// the vessel in rows (the tilt), .d.y a slosh impulse this step.
@group(0) @binding(0) var<storage, read> scene: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> fluid: array<vec2f>;

var<workgroup> heights: array<f32, 16>;

@compute @workgroup_size(16)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
  let vessel = group.x;
  let i = local.x;
  let base = VESSEL_BASE + vessel * 4u;
  let c = scene[base + 2u];
  let d = scene[base + 3u];
  let dt = clamp(scene[3].x, 0.0, 1.0 / 30.0) / f32(SUBSTEPS);
  let x = (f32(i) + 0.5) / f32(COLUMNS) - 0.5;
  // The rest surface: the tilt, plus a slow rock so a still vessel still breathes.
  let t = scene[0].w;
  let rest = -c.z * x + 0.22 * sin(6.2832 * x * 0.9 + t * 1.9 + f32(vessel) * 1.7) + 0.1 * sin(6.2832 * x * 1.8 - t * 3.1 + f32(vessel));

  var state = fluid[vessel * COLUMNS + i];
  // A knock pushes one side up and the other down; the springs carry it back and forth.
  state.y += d.y * x * 2.0;

  for (var s = 0; s < SUBSTEPS; s++) {
    heights[i] = state.x;
    workgroupBarrier();
    let left = heights[max(i, 1u) - 1u];
    let right = heights[min(i + 1u, COLUMNS - 1u)];
    let wave = 900.0 * (left + right - 2.0 * state.x);
    let spring = 40.0 * (rest - state.x);
    state.y += (wave + spring - 2.6 * state.y) * dt;
    state.x += state.y * dt;
    workgroupBarrier();
  }

  state.x = clamp(state.x, -6.0, 6.0);
  fluid[vessel * COLUMNS + i] = state;
}
