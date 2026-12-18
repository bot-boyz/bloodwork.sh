// Junction's sandbox holds at most 50 users, and every bloodwork quote that's ordered makes one, so a few e2e runs fill
// it ("You have reached the maximum of 50 Sandbox users") and every order after fails. Each bloodwork e2e that orders
// starts from a clean slate: `clearSandboxUsers` deletes every user in the sandbox (`GET /v2/user`, `DELETE
// /v2/user/<id>`), with the repo root's JUNCTION_API_KEY.

const BASE = "https://api.sandbox.us.junction.com"

type Users = { readonly users: ReadonlyArray<{ readonly user_id: string }> }

// Junction's sandbox answers a 500 now and then, more so under a burst of deletes: each call is tried up to 5 times.
const call = async (url: string, init: RequestInit): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, init)

    if (response.status < 500 || attempt === 5) return response
    await Bun.sleep(1000 * attempt)
  }
}

/**
 * Deletes every Junction sandbox user; answers how many. Deleted users leave the list, so the first page is read again
 * until it's empty (bounded, in case one won't go). A 404 on a delete is a user an earlier try already deleted (that
 * try answered 500), though the list still had it.
 */
export const clearSandboxUsers = async (): Promise<number> => {
  const key = process.env.JUNCTION_API_KEY

  if (!key) throw new Error("JUNCTION_API_KEY is not set (the repo root's .env)")

  const headers = { "x-vital-api-key": key }
  let deleted = 0

  for (let page = 0; page < 20; page++) {
    const response = await call(`${BASE}/v2/user?offset=0&limit=100`, { headers })

    if (!response.ok) throw new Error(`Junction's user list answered ${response.status}: ${await response.text()}`)
    // SAFETY: Junction's documented user list (docs.junction.com, GET /v2/user).
    const { users } = (await response.json()) as Users

    if (users.length === 0) return deleted

    for (const { user_id } of users) {
      const gone = await call(`${BASE}/v2/user/${user_id}`, { method: "DELETE", headers })

      if (gone.ok) deleted++
      else if (gone.status !== 404) throw new Error(`deleting Junction user ${user_id} answered ${gone.status}`)
    }

    await Bun.sleep(500)
  }

  throw new Error("Junction's sandbox still lists users after 20 rounds of deletes")
}
