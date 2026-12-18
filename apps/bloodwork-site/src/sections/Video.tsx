import { SECTIONS } from "../content"

// The portfolio video (apps/bloodwork-video, with its voice-over): 1080p H.264 from R2 (apps/bloodwork src/video.ts),
// loaded only on play. The section is the page inverted (bone tinted toward blood, dark text), since the video's own
// background is the page's, and the player sits on it with rounded corners and an oxblood shadow.
export const Video = () => (
  <section
    id={SECTIONS.video}
    aria-labelledby="video-title"
    className="bg-[color-mix(in_oklab,var(--bone)_90%,var(--blood))] text-void"
  >
    <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-8 lg:py-28">
      <h2 id="video-title" className="m-0 font-medium text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
        How it’s built, in 1:44
      </h2>
      <p className="mt-4 mb-10 max-w-[40rem] text-pretty text-lg text-void/70 leading-normal">
        An agent orders a blood test start to finish, cut with the code behind each step: the MCP server, the wallet
        payment and the durable workflow that runs the order.
      </p>
      {/* oxlint-disable-next-line react-doctor/media-has-caption -- the voice-over ships without captions */}
      <video
        aria-labelledby="video-title"
        controls
        preload="none"
        playsInline
        poster="/video/bloodwork-poster.webp"
        width={1920}
        height={1080}
        className="block h-auto w-full rounded-2xl bg-void shadow-[0_40px_90px_-30px_rgb(55_4_8/0.65),0_12px_30px_-12px_rgb(10_6_6/0.45)]"
      >
        <source src="/video/bloodwork.mp4" type="video/mp4" />
      </video>
    </div>
  </section>
)
