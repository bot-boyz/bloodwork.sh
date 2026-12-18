# bloodwork-video: bloodwork.sh's portfolio video

A Remotion (4.0.548) video for an engineer evaluating how bloodwork.sh is built
(open source, running as a sandbox demo): an agent's conversation ordering a blood test is the spine, cut
away at each beat to the code and to diagrams. 1920×1080 at 30 fps, for a voice-over the owner records
(`VO.md`: each line's scene and times, and the file:line behind every claim). Remotion's license is free for
individuals and companies of up to 3 employees; past that it needs a Company License (remotion.dev/docs/license).

- `scripts/excerpts.ts` reads the code the cut-aways show (`src/scenes/Cuts.tsx`, drawn by `src/ui/Code.tsx`) from
  the repo, and effect-monetization's from the version packages/payments resolves, into `src/excerpts.gen.json`, with
  real line numbers; `dev`, `render` and `stills` run it first. When the
  source moves, fix the ranges there and the callouts' lines in `Cuts.tsx`, and VO.md's notes.
- The diagrams (`src/scenes/Architecture.tsx`, `SharedQuote.tsx`, `Workflow.tsx`) are drawn from `src/ui/Diagram.tsx`'s
  nodes and wires, placed in the frame's own pixels. Architecture follows apps/bloodwork's `alchemy.run.ts` and
  `bindings.ts`; keep it in step with them.
- `bun run dev` (here): Remotion Studio on :8730. `bun run render`: `out/bloodwork.mp4` (root: `bun run
  video`). `bun run stills`: one PNG per scene in `out/stills/`, a second before each scene ends. `out/` is
  gitignored.
- `src/timeline.ts` is every time in the video: the scenes' lengths in order, the UI sounds' cues, and `VOICEOVER`,
  the slot for the recorded voice-over (a file in `public/`). Retime there.
- The look and words are the site's: Plex from bloodwork-site's `src/fonts/faces.css`, the palette from its
  `theme.css` (`src/brand.ts`, with the site's colour rules), the setup prompt, agents and markers
  from its `content.ts`, the wordmark and logos from its files. The sample order's codes and card prices are
  the real quote's on the day the video was made (`src/data.ts`); its patient, center, times, ids and results
  are made up, and every scene that shows them says "sample order".
- Tool calls use mcp.ts' real tool names and arguments. Every claim must be in the code (VO.md cites it). The card by
  Stripe shared payment token isn't shown: it was never turned on.
- Remotion renders frame by frame: animate from `useCurrentFrame()` (`src/ui/motion.ts`), never CSS transitions.
  `src/fonts.tsx` holds the render until Plex has loaded.
- Sounds: Button Sounds by Josh Comeau (`button-sounds`, MIT, audio files included: its docs/raw-audio-files.md),
  recorded clicks, three cues only. No generated music or synthesized sound.
