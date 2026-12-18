// A fresh testnet wallet for a CLI host to pay from, funded by the faucets without a person: Tempo's testnet faucet
// (MPP's stablecoins) and Coinbase CDP's Base Sepolia faucet (x402's USDC, with the root .env's CDP key). One key holds
// both, since both are EVM; the agent gets it as MPPX_PRIVATE_KEY, which `mppx` pays with. Sandbox orders cost $0.01
// on testnet (apps/bloodwork's src/payment.ts), so one faucet drip pays many.
import { Effect, Redacted } from "effect"
import { createClient, http } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { tempoModerato } from "viem/chains"
import { Actions } from "viem/tempo"
import { cdpBearer } from "../../packages/payments/cdp.ts"

const FAUCET = "https://api.cdp.coinbase.com/platform/v2/evm/faucet"

/** The request CDP signs the JWT for: method, host and path. */
const FAUCET_URI = "POST api.cdp.coinbase.com/platform/v2/evm/faucet"

export interface Wallet {
  readonly privateKey: `0x${string}`
  readonly address: string
  readonly funding: ReadonlyArray<string>
}

/** A new key, funded on Tempo's testnet and with Base Sepolia USDC; `funding` says what each faucet answered. */
export const fundedWallet = async (): Promise<Wallet> => {
  const privateKey = generatePrivateKey()
  const account = privateKeyToAccount(privateKey)

  const tempo = Actions.faucet.fundSync(createClient({ chain: tempoModerato, transport: http() }), { account }).then(
    () => "tempo testnet: funded",
    (error: unknown) => `tempo testnet: ${error instanceof Error ? error.message : String(error)}`
  )

  const usdc = async () => {
    const id = process.env.COINBASE_API_KEY_ID
    const secret = process.env.COINBASE_API_KEY_SECRET

    if (!id || !secret) return "base sepolia usdc: no COINBASE_API_KEY_ID/SECRET in the environment"

    const headers = await Effect.runPromise(cdpBearer({ id, secret: Redacted.make(secret) }, FAUCET_URI))

    const response = await fetch(FAUCET, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ address: account.address, network: "base-sepolia", token: "usdc" })
    })

    return `base sepolia usdc: ${response.status} ${(await response.text()).slice(0, 120)}`
  }

  const funding = await Promise.all([tempo, usdc()])

  return { privateKey, address: account.address, funding }
}
