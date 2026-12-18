// The Worker's services, as one layer: the database, Junction, Stripe, the order workflows, email, signing, analytics,
// the wallet rails and the R2 buckets, with their config. effect-cf's runtime provides what it needs (the environment,
// as bindings and as `Config`); the fetch handler (src/index.ts) and the cron build it once per isolate.
import { Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { Analytics } from "./analytics.ts"
import { Maps, Media } from "./bucketFile.ts"
import { Database } from "./database.ts"
import { EmailLayer } from "./email.ts"
import { EmailHash } from "./emailHash.ts"
import { Junction, JunctionConfig } from "./junction.ts"
import { DevMode } from "./mode.ts"
import { Orders } from "./orders.ts"
import { Payments } from "./payment.ts"
import { Stripe, StripeConfig } from "./stripe.ts"
import { Tokens } from "./token.ts"

export const WorkerServices = Layer.mergeAll(
  Database.layer,
  Junction.layer.pipe(Layer.provide(JunctionConfig.layer)),
  Stripe.layer.pipe(Layer.provide(StripeConfig.layer)),
  Orders.layer,
  EmailLayer,
  Tokens.layer,
  EmailHash.layer,
  Analytics.layer,
  Payments.pipe(Layer.provide(Database.layer)),
  Maps.layer({ binding: "MAPS" }),
  Media.layer({ binding: "MEDIA" })
).pipe(Layer.provideMerge(FetchHttpClient.layer), Layer.provideMerge(DevMode.layer))

export type WorkerServices = Layer.Success<typeof WorkerServices>
