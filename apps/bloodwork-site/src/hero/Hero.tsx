import { agentById, agentIndex, AGENTS, markerById, markerIndex, MARKERS } from "../content"
import { selectAgent, selectMarker, useSelection } from "../selection"
import { AgentLogo } from "./AgentLogo"
import { Reel, type ReelItem } from "./Reel"

const AGENT_ITEMS: readonly ReelItem[] = AGENTS.map((agent) => ({
  id: agent.id,
  label: agent.name,
  icon: <AgentLogo agent={agent.id} className="mr-[0.22em] size-[0.72em] self-center" />
}))

const MARKER_ITEMS: readonly ReelItem[] = MARKERS.map((marker) => ({ id: marker.id, label: marker.name }))

// The headline with its two reels and the subhead, in three lines at every width ("hey [agent]," / "let’s test my" /
// "[marker]."). --headline (App.tsx) sizes it so the widest line ("hey [Claude Code],", about 9.6em) fits the column.
export const Hero = () => {
  const { agent, marker } = useSelection()

  return (
    <section
      aria-labelledby="hero-title"
      className="relative z-10 mt-6 px-4 sm:px-8 lg:col-start-1 lg:row-start-1 lg:mt-0 lg:px-0"
    >
      <h1
        id="hero-title"
        aria-label={`hey ${agentById(agent).name}, let’s test my ${markerById(marker).name}.`}
        className="m-0 font-medium text-[length:var(--headline)] leading-[1.5] tracking-[-0.02em]"
      >
        hey{" "}
        <Reel
          label="Agent"
          items={AGENT_ITEMS}
          index={agentIndex(agent)}
          onChange={(i) => selectAgent(AGENTS[i]?.id ?? "claude")}
          period={3000}
          delay={1800}
        />
        ,<br />
        let’s test my
        <br />
        <Reel
          label="Marker"
          items={MARKER_ITEMS}
          index={markerIndex(marker)}
          onChange={(i) => selectMarker(MARKERS[i]?.id ?? "apob")}
          period={3400}
          delay={3300}
        />
        .
      </h1>
      <p className="mt-8 mb-0 max-w-[36rem] text-ash text-lg leading-normal lg:text-xl">
        Quest & Labcorp blood tests your agent can order, book and pay for using x402, MPP, or card. Running here as a
        sandbox demo on a test lab, paid with a test card or testnet funds.
      </p>
    </section>
  )
}
