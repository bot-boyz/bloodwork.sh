import { MCP_URL, SETUP_PROMPT } from "./content"

// For whoever opens devtools: one console.log of an ASCII blood drip (the pour in blood, the falling drops in
// arterial) with the bit on its own last line, then the MCP URL and the setup prompt for anyone who came looking for
// them. The homepage calls it once they hydrate.

const POUR = [
  "▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄",
  "██████████████████████████████████████",
  "█████▛▜████████▛▀▜██████▛▀▀▜█████▛▜███",
  " ▜██▛  ▜██████▛   ▜████▛    ▀███▛  ▜█▛",
  "  ██    ▜████▛     ▜██▛      ▐█▌    █",
  "  ▜▛     ▜██▛       ██       ▐█▌    ▀",
  "  ▐▌      ██        ▜▛        █",
  "   ▘      ▐▌        ▐▌        ▀",
  "          ▐▌         ▘",
  "           ▘"
]

const DROPS = [
  "                              ▗▖",
  "   ▗▖                        ▟██▙",
  "  ▟██▙                       ▜██▛",
  "  ▜██▛                        ▀▀",
  "   ▀▀"
]

const BIT = "bloodwork? sure hope it does haha"

const MONO = 'font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-size: 12px; line-height: 1;'

export const printConsole = (): void => {
  console.log(
    `%c${POUR.join("\n")}\n%c${DROPS.join("\n")}\n\n%c${BIT}`,
    `${MONO} color: #df202e;`,
    `${MONO} color: #ff4549;`,
    'font-family: "IBM Plex Sans", system-ui, sans-serif; font-size: 14px; color: #eee7dd;'
  )
  console.log(`%cMCP server: %c${MCP_URL}`, "color: #998f90;", "color: #ff4549;")
  console.log(`%cGive this to your agent:%c\n\n${SETUP_PROMPT}`, "color: #998f90;", MONO)
}
