import { agentById, markerById, SECTIONS } from "../content"
import { SetupPrompt } from "../hero/SetupPrompt"
import { useSelection } from "../selection"

// The close: the hero's line again, with whatever the reels last showed, and the same setup prompt.
export const Cta = () => {
  const { agent, marker } = useSelection()

  return (
    <section id={SECTIONS.cta} aria-labelledby="cta-title" className="border-vein border-t">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-10 px-4 py-20 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-28">
        <div>
          <h2
            id="cta-title"
            className="m-0 font-medium text-[length:clamp(2.25rem,5vw,3.5rem)] leading-[1.15] tracking-[-0.02em]"
          >
            hey {agentById(agent).name},
            <br />
            let’s test my {markerById(marker).name}.
          </h2>
          <p className="mt-6 mb-0 max-w-[32rem] text-bone/85">
            Paste the prompt into your agent, then ask for the test you want. The sandbox runs the whole order on a test
            card or testnet funds.
          </p>
        </div>
        <SetupPrompt where="cta" />
      </div>
    </section>
  )
}
