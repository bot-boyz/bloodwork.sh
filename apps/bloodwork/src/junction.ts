// bloodwork's Junction client: the lab API (docs.junction.com) with `x-vital-api-key`, on Junction's sandbox
// (`JUNCTION_API_URL`). Every call is checked against the sandbox by
// e2e/bloodwork-junction.ts, which records the answers. Schemas keep the fields we use; Junction's extra fields are
// ignored when decoding.
import { Config, Context, Effect, Layer, Predicate, Redacted, Schema } from "effect"
import { HttpClient, type HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http"

export class JunctionConfig extends Context.Service<JunctionConfig, { readonly apiKey: Redacted.Redacted }>()(
  "bloodwork/JunctionConfig"
) {
  static readonly make = Effect.gen(function* () {
    return { apiKey: yield* Config.Redacted("JUNCTION_API_KEY") }
  })

  static readonly layer = Layer.effect(this, this.make)
}

/** Junction refused the request (`status` is its HTTP status), couldn't be reached (0), or answered unexpectedly (502). */
export class JunctionError extends Schema.TaggedError<JunctionError>()("JunctionError", {
  status: Schema.Finite,
  message: Schema.String
}) {}

/** A Junction read, undefined when there's nothing there yet (a 404). */
export const orAbsent = <A, R>(read: Effect.Effect<A, JunctionError, R>) =>
  Effect.catchIf(
    read,
    (error) => error.status === 404,
    () => Effect.succeed(undefined)
  )

// ── catalog ───────────────────────────────────────────────────────────────────

/**
 * Whether this process reads Junction's production: only `sync:tests` (`JUNCTION_PRODUCTION=true`, under Bun, where
 * import.meta.env is process.env), which reads the real catalog's prices for the site's test pages. Vite exposes only
 * VITE_ variables, so the Worker never does, nor the order pool, whose environment is its workflow's captured config.
 */
const PRODUCTION =
  (typeof import.meta.env === "undefined" ? globalThis.process?.env : import.meta.env)?.JUNCTION_PRODUCTION === "true"

/** Junction's API: its US sandbox, where bloodwork.sh runs every order; production for `sync:tests`. */
export const JUNCTION_API_URL = PRODUCTION ? "https://api.us.junction.com" : "https://api.sandbox.us.junction.com"

/** The labs we sell: Junction's `lab_id`s (`GET /v3/lab_tests/labs`), which differ between its sandbox and production. */
export const LABS: Readonly<Record<"quest" | "labcorp", number>> = PRODUCTION
  ? { quest: 7, labcorp: 5 }
  : { quest: 4, labcorp: 6 }

export type Lab = keyof typeof LABS

/**
 * The consents an order records, each with the time the patient gave it: Junction's HIPAA authorization (naming us as
 * the recipient) and its physician network's telehealth consent, and our terms.
 */
export const CONSENTS = ["hipaa-authorization", "terms-of-use", "telehealth-informed-consent"] as const

/**
 * An ask-on-order-entry question a lab puts on a marker. An order answers it in `aoe_answers` by its `id`; a `choice`'s
 * answer is one of `answers`' codes. Junction answers the fasting ones (Labcorp's `FSTING`) from the order's fasting
 * setting.
 */
export const Question = Schema.Struct({
  id: Schema.Int,
  code: Schema.String,
  /** The question's text, e.g. "BLOOD LEAD PURPOSE". */
  value: Schema.String,
  /** `choice`, `multi_choice`, `numeric` or `text`. */
  type: Schema.String,
  /** Junction refuses an order that leaves a required question unanswered. */
  required: Schema.Boolean,
  answers: Schema.Array(Schema.Struct({ code: Schema.String, value: Schema.String }))
})

export type Question = typeof Question.Type

/**
 * A biomarker or panel a lab runs. `provider_id` is the lab's own test code (Quest ApoB `5224`, Labcorp `167015`), what
 * an order's `add_on.provider_ids` takes. Its price is in the page's `pricing` (with `includePricing`), by its `id`.
 */
export const Marker = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  slug: Schema.String,
  description: Schema.NullOr(Schema.String),
  lab_id: Schema.Int,
  provider_id: Schema.NullOr(Schema.String),
  /** "biomarker", "panel", …; null for some of Labcorp's markers. */
  type: Schema.NullOr(Schema.String),
  a_la_carte_enabled: Schema.Boolean,
  is_orderable: Schema.Boolean,
  /** Calendar days from collection to results: the 90-day p90 and p95 (`null` without enough history). */
  common_tat_days: Schema.NullOr(Schema.Finite),
  worst_case_tat_days: Schema.NullOr(Schema.Finite),
  /** The 90-day median and the last 7 days' percentiles; Junction leaves them out unless the team has them enabled. */
  p50_tat_days_past_90_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  p50_tat_days_past_7_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  p90_tat_days_past_7_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  p95_tat_days_past_7_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  /** Ask-on-order-entry questions (e.g. Labcorp's FASTING), when the marker has any. */
  aoe: Schema.NullOr(Schema.Struct({ questions: Schema.Array(Question) })),
  /** What the lab reports for it: one result for a biomarker, several for a panel. */
  expected_results: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        provider_id: Schema.NullOr(Schema.String),
        loinc: Schema.NullOr(Schema.Struct({ code: Schema.String, unit: Schema.NullOr(Schema.String) }))
      })
    )
  )
})

export type Marker = typeof Marker.Type

/**
 * A marker's lab charge, in minor units (cents): the base, plus each modifier whose every condition holds (`us_state`:
 * the patient's state is in `any_of`; `reflex`: a follow-up test the lab runs only if needed, a range). Junction may add
 * conditions, and a modifier with one we don't know is ignored (docs: "Order Pricing"). A price Junction doesn't have is
 * `unspecified`. The sandbox's prices are fictional.
 */
export const MarkerPricing = Schema.Struct({
  base_amount_minor: Schema.optionalKey(Schema.Int),
  unspecified: Schema.optionalKey(Schema.String),
  modifiers: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        delta_amount_minor: Schema.Union([Schema.Int, Schema.Struct({ minimum: Schema.Int, maximum: Schema.Int })]),
        conditions: Schema.Struct({
          us_state: Schema.optionalKey(Schema.Struct({ any_of: Schema.Array(Schema.String) }))
        }),
        keys: Schema.Array(Schema.String)
      })
    )
  )
})

export type MarkerPricing = typeof MarkerPricing.Type

const MarkerPage = Schema.Struct({
  markers: Schema.Array(Marker),
  total: Schema.Int,
  page: Schema.Int,
  size: Schema.Int,
  pages: Schema.Int,
  /** With `includePricing`: each marker's lab charge, keyed by its `id`. */
  pricing: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ currency: Schema.String, data: Schema.Record(Schema.String, MarkerPricing) }))
  )
})

export type MarkerPage = typeof MarkerPage.Type

export interface MarkerSearch {
  /**
   * A marker's or panel's name or test code; Junction matches it loosely ("apob" finds Apolipoprotein B). Without it,
   * every marker, a page at a time.
   */
  readonly name?: string
  readonly labs?: ReadonlyArray<Lab>
  readonly aLaCarte?: boolean
  readonly includePricing?: boolean
  /** 1-based. */
  readonly page?: number
  /** Junction's default page is 50, its maximum 100. */
  readonly size?: number
}

/** A team's lab test (`GET /v3/lab_test`); an à-la-carte order makes one with `auto_generated: true`. */
export const LabTest = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  slug: Schema.optionalKey(Schema.String),
  method: Schema.String,
  status: Schema.optionalKey(Schema.String),
  fasting: Schema.Boolean,
  auto_generated: Schema.Boolean,
  lab: Schema.NullOr(Schema.Struct({ id: Schema.Int, slug: Schema.String, name: Schema.String })),
  /** The largest of its markers' turnaround days (p90 and p95 over 90 days); null if any marker has none. */
  common_tat_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  worst_case_tat_days: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  markers: Schema.NullOr(
    Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String, provider_id: Schema.NullOr(Schema.String) }))
  )
})

export type LabTest = typeof LabTest.Type

const LabTestPage = Schema.Struct({ data: Schema.Array(LabTest), next_cursor: Schema.NullOr(Schema.String) })

// ── patient service centers ───────────────────────────────────────────────────

/**
 * `GET /v3/order/area/info`: per lab, how many PSCs are within the radius and whether Junction books them
 * (`appointment_scheduling_via_junction` in `capabilities`).
 */
const AreaInfo = Schema.Struct({
  zip_code: Schema.String,
  central_labs: Schema.Record(
    Schema.String,
    Schema.Struct({
      lab_id: Schema.Int,
      supported_bill_types: Schema.Array(Schema.String),
      patient_service_centers: Schema.Struct({
        within_radius: Schema.Int,
        radius: Schema.String,
        capabilities: Schema.Array(Schema.String)
      })
    })
  )
})

export type AreaInfo = typeof AreaInfo.Type

const PscAddress = Schema.Struct({
  first_line: Schema.String,
  second_line: Schema.NullOr(Schema.String),
  city: Schema.String,
  state: Schema.String,
  zip_code: Schema.String
})

/** A 20-minute slot; its `booking_key` books it (sandbox: 7 am to noon, `America/New_York`, every day). */
const Slot = Schema.Struct({
  booking_key: Schema.String,
  /** UTC; show it in the site's `iana_timezone`. */
  start: Schema.String,
  end: Schema.String,
  num_appointments_available: Schema.NullOr(Schema.Int)
})

/**
 * `POST /v3/order/psc/appointment/availability`: one entry per site and day (a week of days per site), with that day's
 * slots. Needs no order.
 */
const Availability = Schema.Struct({
  slots: Schema.Array(
    Schema.Struct({
      location: Schema.Struct({
        code: Schema.String,
        name: Schema.String,
        /** Miles from the ZIP. */
        distance: Schema.Finite,
        address: PscAddress,
        iana_timezone: Schema.String,
        location: Schema.Struct({ lat: Schema.Finite, lng: Schema.Finite })
      }),
      date: Schema.String,
      slots: Schema.Array(Slot)
    })
  ),
  timezone: Schema.NullOr(Schema.String)
})

export type Availability = typeof Availability.Type

// ── pricing ───────────────────────────────────────────────────────────────────

/**
 * Minor units (cents). A modifier applies only under its conditions (`critical_care`: a critical result, `reflex`: a
 * follow-up test). A price
 * Junction doesn't have comes as `unspecified` ("price_unavailable") with no amount, for the marker and for any total
 * that includes it.
 */
const Pricing = Schema.Struct({
  base_amount_minor: Schema.optionalKey(Schema.Int),
  unspecified: Schema.optionalKey(Schema.String),
  modifiers: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        /** A range when the amount depends on the result (`reflex`: a follow-up test the lab runs only if needed). */
        delta_amount_minor: Schema.Union([Schema.Int, Schema.Struct({ minimum: Schema.Int, maximum: Schema.Int })]),
        keys: Schema.Array(Schema.String)
      })
    )
  )
})

/**
 * `POST /v3/lab_test/estimate_order_set_pricing`: per order set, the total and its components: `requisition_charge`
 * (the physician), `placed_order_charge`, `lab_charge` (with `marker_breakdown` keyed by Junction's marker id, not the
 * lab's code), `draw_charge` and `critical_care_charge` (0 unless a result is critical).
 */
const PricingEstimate = Schema.Struct({
  currency: Schema.String,
  data: Schema.Array(
    Schema.Struct({
      aggregate_pricing: Pricing,
      components: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          pricing: Pricing,
          marker_breakdown: Schema.optionalKey(Schema.Record(Schema.String, Pricing))
        })
      )
    })
  )
})

export type PricingEstimate = typeof PricingEstimate.Type

// ── users and orders ──────────────────────────────────────────────────────────

const User = Schema.Struct({ user_id: Schema.String, client_user_id: Schema.String })

/** `POST /v2/user` for a `client_user_id` that exists: 400, with the existing user's id. */
const UserExists = Schema.Struct({
  detail: Schema.Struct({ error_message: Schema.String, user_id: Schema.String })
})

const Event = Schema.Struct({ created_at: Schema.String, status: Schema.String })

/**
 * An order. `status` is the high level (`received`, `collecting_sample`, `sample_with_lab`, `completed`, `cancelled`,
 * `failed`), `last_event.status` the full one, e.g. `received.walk_in_test.requisition_created`. Its
 * `order_transaction` groups it with any order Junction makes from it (a redraw); results the lab can't match to an
 * order are traced back through the transaction's id.
 */
export const Order = Schema.Struct({
  id: Schema.String,
  user_id: Schema.String,
  status: Schema.String,
  last_event: Event,
  events: Schema.Array(Event),
  lab_test: LabTest,
  details: Schema.Struct({
    type: Schema.String,
    data: Schema.NullOr(Schema.Struct({ appointment_id: Schema.optionalKey(Schema.NullOr(Schema.String)) }))
  }),
  order_transaction: Schema.optionalKey(Schema.NullOr(Schema.Struct({ id: Schema.String, status: Schema.String }))),
  sample_id: Schema.NullOr(Schema.String),
  /** The results' overall interpretation once there are any: `normal`, `abnormal` or `critical`. */
  interpretation: Schema.NullOr(Schema.String),
  physician: Schema.NullOr(Schema.Struct({ first_name: Schema.String, last_name: Schema.String, npi: Schema.String })),
  /** Dates (YYYY-MM-DD): collection plus the lab test's common and worst-case days; null until the sample is collected. */
  expected_result_by_date: Schema.NullOr(Schema.String),
  worst_case_result_by_date: Schema.optionalKey(Schema.NullOr(Schema.String))
})

export type Order = typeof Order.Type

/** Creating or cancelling an order answers it wrapped; reading one answers it bare. */
const Estimate = Schema.Struct({
  original_estimate: Schema.NullOr(Schema.String),
  current_estimate: Schema.NullOr(Schema.String)
})

/**
 * Junction's order tracking (`GET /v3/order/<id>/tracking`, and the data of `labtest.order_tracking.updated`): when
 * final results and each marker are expected, and every revision with its source and reason. `source` and `status`
 * are open strings, since Junction's enums are non-exhaustive.
 */
export const OrderTracking = Schema.Struct({
  order_id: Schema.String,
  expected_at: Schema.Struct({ final_results: Schema.NullOr(Estimate) }),
  markers: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Schema.String,
      status: Schema.String,
      expected_at: Schema.NullOr(Estimate)
    })
  ),
  updates: Schema.Array(
    Schema.Struct({
      created_at: Schema.String,
      reason: Schema.NullOr(Schema.String),
      revised_estimate: Schema.NullOr(Schema.String),
      source: Schema.String
    })
  )
})

export type OrderTracking = typeof OrderTracking.Type

const OrderEnvelope = Schema.Struct({ status: Schema.String, message: Schema.String, order: Order })

export interface Patient {
  readonly firstName: string
  readonly lastName: string
  /** YYYY-MM-DD. */
  readonly dob: string
  readonly gender: "female" | "male"
  /** E.164, e.g. +15125550123. */
  readonly phone: string
  readonly email: string
}

export interface PatientAddress {
  readonly firstLine: string
  readonly secondLine?: string
  readonly city: string
  /** Two-letter code. */
  readonly state: string
  readonly zip: string
}

export interface OrderRequest {
  /** From `createUser`. */
  readonly userId: string
  /** One lab's test codes (`Marker.provider_id`); Junction makes an `auto_generated` lab test of them. */
  readonly providerIds: ReadonlyArray<string>
  readonly patient: Patient
  readonly address: PatientAddress
  /** When the patient accepted each consent: the HIPAA authorization, terms of use and telehealth consent (ISO 8601). */
  readonly consents: Readonly<Record<(typeof CONSENTS)[number], string>>
  /** Junction returns the first order for a repeated key, so a retried create never orders twice. */
  readonly idempotencyKey: string
}

// ── appointments ──────────────────────────────────────────────────────────────

/**
 * A PSC appointment. `status` is the provider's (`confirmed`, `cancelled`), `event_status` Junction's normalized one
 * (`scheduled`, `cancelled`, …); `external_id` is the code the patient gives at the PSC.
 */
export const Appointment = Schema.Struct({
  id: Schema.String,
  order_id: Schema.String,
  address: PscAddress,
  location_name: Schema.NullOr(Schema.String),
  start_at: Schema.String,
  end_at: Schema.String,
  iana_timezone: Schema.String,
  provider: Schema.String,
  status: Schema.String,
  event_status: Schema.String,
  external_id: Schema.NullOr(Schema.String),
  can_reschedule: Schema.Boolean
})

export type Appointment = typeof Appointment.Type

/** Reasons an appointment cancel must name (sandbox: one, "Other"). */
const CancellationReasons = Schema.Array(
  Schema.Struct({ id: Schema.String, name: Schema.String, is_refundable: Schema.Boolean })
)

// ── results ───────────────────────────────────────────────────────────────────

/**
 * One reported result. `result` is always the lab's text; `value`, numeric results' number, is deprecated at Junction
 * and may stop coming.
 */
export const Result = Schema.Struct({
  name: Schema.String,
  slug: Schema.String,
  value: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  result: Schema.String,
  type: Schema.String,
  unit: Schema.NullOr(Schema.String),
  min_range_value: Schema.NullOr(Schema.Finite),
  max_range_value: Schema.NullOr(Schema.Finite),
  reference_range: Schema.NullOr(Schema.String),
  /** `normal`, `abnormal` or `critical`. */
  interpretation: Schema.String,
  loinc: Schema.NullOr(Schema.String),
  notes: Schema.NullOr(Schema.String),
  timestamp: Schema.NullOr(Schema.String),
  /** The ordered markers this result belongs to, by Junction's marker id. */
  source_markers: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Struct({ marker_id: Schema.Int }))))
})

export type Result = typeof Result.Type

/** `GET /v3/order/{id}/result`: 404 until there are results. */
const Results = Schema.Struct({
  metadata: Schema.Struct({
    /** `partial` or `final`. */
    status: Schema.String,
    interpretation: Schema.String,
    laboratory: Schema.String,
    date_reported: Schema.String,
    date_collected: Schema.NullOr(Schema.String),
    specimen_number: Schema.NullOr(Schema.String)
  }),
  results: Schema.Array(Result),
  missing_results: Schema.NullOr(Schema.Array(Schema.Unknown))
})

export type Results = typeof Results.Type

/** The sandbox's simulated results (`simulate`). */
export interface Simulation {
  readonly interpretation?: "normal" | "abnormal" | "critical"
  readonly result_types?: ReadonlyArray<"numeric" | "comment" | "range">
  readonly has_missing_results?: boolean
}

// ── the service ───────────────────────────────────────────────────────────────

/**
 * Junction's error body: `detail` is a message ("This order doesn't exist."), a validation list (`[{ loc, msg }]`), or
 * an object with `error_message`.
 */
const ErrorBody = Schema.Struct({
  detail: Schema.Union([
    Schema.String,
    Schema.Array(
      Schema.Struct({ loc: Schema.Array(Schema.Union([Schema.String, Schema.Finite])), msg: Schema.String })
    ),
    Schema.Struct({ error_message: Schema.String })
  ])
})

const messageOf = (detail: typeof ErrorBody.Type.detail) => {
  if (Predicate.isString(detail)) return detail

  if ("error_message" in detail) return detail.error_message

  return detail.map((d) => `${d.loc.join(".")}: ${d.msg}`).join("; ")
}

/** A failed call as a `JunctionError`: an undecodable answer is a 502, a request that never got one a 0. */
const errorOf = (error: JunctionError | Schema.SchemaError | HttpClientError.HttpClientError) => {
  if (Predicate.isTagged(error, "JunctionError")) return error

  if (Predicate.isTagged(error, "SchemaError")) {
    return new JunctionError({ status: 502, message: `Unexpected answer from Junction: ${error.message}` })
  }

  return new JunctionError({ status: 0, message: `Junction is unreachable: ${error.message}` })
}

/** Junction's 4xx/5xx as a `JunctionError` with its message. */
const failure = (response: HttpClientResponse.HttpClientResponse) =>
  HttpClientResponse.schemaBodyJson(ErrorBody)(response).pipe(
    Effect.map((b) => messageOf(b.detail)),
    Effect.orElseSucceed(() => `HTTP ${response.status}`),
    Effect.flatMap((message) => new JunctionError({ status: response.status, message }))
  )

/** The response, or Junction's 4xx/5xx as a `JunctionError`. */
const execute = (http: HttpClient.HttpClient, request: HttpClientRequest.HttpClientRequest) =>
  http.execute(request).pipe(Effect.filterOrElse((response) => response.status < 400, failure))

/** A JSON request's answer, decoded with `schema`. */
const send = <A>(
  http: HttpClient.HttpClient,
  request: HttpClientRequest.HttpClientRequest,
  schema: Schema.Codec<A, unknown>
) =>
  execute(http, request.pipe(HttpClientRequest.acceptJson)).pipe(
    Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    Effect.mapError(errorOf)
  )

/** A PDF's bytes. */
const pdf = (http: HttpClient.HttpClient, path: string) =>
  execute(http, HttpClientRequest.get(path).pipe(HttpClientRequest.accept("application/pdf"))).pipe(
    Effect.flatMap((response) => response.arrayBuffer),
    Effect.map((buffer) => new Uint8Array(buffer)),
    Effect.mapError(errorOf)
  )

const json = (request: HttpClientRequest.HttpClientRequest, body: Schema.Json) =>
  HttpClientRequest.bodyJsonUnsafe(request, body)

const order = (id: string) => `/v3/order/${encodeURIComponent(id)}`

/** Junction's API, as the Worker and the order workflow's steps call it. */
export interface JunctionClient {
  /** `GET /v3/lab_tests/markers`: the labs' orderable markers and panels by name or code, a page at a time. */
  readonly searchMarkers: (search: MarkerSearch) => Effect.Effect<MarkerPage, JunctionError>
  /** `GET /v3/lab_test`: the team's lab tests (saved panels and the ones à-la-carte orders made). */
  readonly labTests: Effect.Effect<typeof LabTestPage.Type, JunctionError>
  /** `GET /v3/order/area/info`: PSC counts near a ZIP, per lab, and whether Junction books them. */
  readonly areaInfo: (
    zip: string,
    radiusMiles: number,
    labs: ReadonlyArray<Lab>
  ) => Effect.Effect<AreaInfo, JunctionError>
  /**
   * `POST /v3/order/psc/appointment/availability`: a lab's PSCs near a ZIP with a week of open slots. Junction's 404
   * (`appointment_slots_not_found`: no open slot nearby, as for Quest in Arizona, whose centers Junction books only as
   * `sonora_quest`) is no slots.
   */
  readonly pscAvailability: (lab: Lab, zip: string, radiusMiles: number) => Effect.Effect<Availability, JunctionError>
  /** `POST /v3/lab_test/estimate_order_set_pricing`: what Junction charges for a walk-in order of those codes. */
  readonly estimatePricing: (
    providerIds: ReadonlyArray<string>,
    state: string
  ) => Effect.Effect<PricingEstimate, JunctionError>
  /**
   * `POST /v2/user`: the Junction user for our id (the quote's). Junction refuses a `client_user_id` it has (400,
   * naming the existing user), which answers that user, so it's safe to repeat.
   */
  readonly createUser: (clientUserId: string) => Effect.Effect<string, JunctionError>
  /**
   * `POST /v3/order`: a walk-in order for one lab's codes, billed to us (`client_bill`), signed by Junction's physician
   * network. The `X-Idempotency-Key` makes a retry answer the first order.
   */
  readonly createOrder: (request: OrderRequest) => Effect.Effect<Order, JunctionError>
  /** `GET /v3/order/{id}`. */
  readonly getOrder: (orderId: string) => Effect.Effect<Order, JunctionError>
  /**
   * `POST /v3/order/{id}/cancel`: a walk-in order can be cancelled until the sample is collected. It leaves a booked
   * appointment alone (`cancelAppointment` first). Cancelling a cancelled order answers it again.
   */
  readonly cancelOrder: (orderId: string) => Effect.Effect<Order, JunctionError>
  /** `POST /v3/order/{id}/psc/appointment/book`: refused until the order is `requisition_created`. */
  readonly bookAppointment: (orderId: string, bookingKey: string) => Effect.Effect<Appointment, JunctionError>
  /** `GET /v3/order/{id}/psc/appointment`: the order's appointment, cancelled ones included. */
  readonly getAppointment: (orderId: string) => Effect.Effect<Appointment, JunctionError>
  /** `PATCH /v3/order/{id}/psc/appointment/reschedule`: moves the appointment to another slot (same id and code). */
  readonly rescheduleAppointment: (orderId: string, bookingKey: string) => Effect.Effect<Appointment, JunctionError>
  /** `GET /v3/order/psc/appointment/cancellation-reasons`. */
  readonly cancellationReasons: Effect.Effect<typeof CancellationReasons.Type, JunctionError>
  /** `PATCH /v3/order/{id}/psc/appointment/cancel` with a reason from `cancellationReasons`. */
  readonly cancelAppointment: (
    orderId: string,
    reasonId: string,
    note?: string
  ) => Effect.Effect<Appointment, JunctionError>
  /** `GET /v3/order/{id}/requisition/pdf`: the requisition the patient brings, once it's created. */
  readonly requisitionPdf: (orderId: string) => Effect.Effect<Uint8Array, JunctionError>
  /** `GET /v3/order/{id}/result`: structured results (404 until there are any). */
  readonly results: (orderId: string) => Effect.Effect<Results, JunctionError>
  /** `GET /v3/order/{id}/result/pdf`: the lab's report. */
  readonly resultPdf: (orderId: string) => Effect.Effect<Uint8Array, JunctionError>
  /**
   * Sandbox only: `POST /v3/order/{id}/test?final_status=<full status>` moves an order along its lifecycle with
   * simulated results. From `ordered` it stops at `requisition_created` whatever the final status; from there it goes
   * all the way, synchronously.
   */
  readonly simulate: (
    orderId: string,
    finalStatus: string,
    simulation?: Simulation
  ) => Effect.Effect<void, JunctionError>
}

/**
 * Junction's client over `HttpClient`, with the key on every request. Reads, and writes Junction makes idempotent (a
 * create with its key), retry a transient failure; the others don't.
 */
const make = Effect.gen(function* () {
  const { apiKey } = yield* JunctionConfig

  const client = (yield* HttpClient.HttpClient).pipe(
    HttpClient.mapRequest((request) =>
      request.pipe(
        HttpClientRequest.prependUrl(JUNCTION_API_URL),
        HttpClientRequest.setHeader("x-vital-api-key", Redacted.value(apiKey))
      )
    )
  )

  const retrying = client.pipe(HttpClient.retryTransient({ times: 2 }))

  const createUser = Effect.fn("Junction.createUser")(function* (clientUserId: string) {
    const response = yield* client
      .execute(json(HttpClientRequest.post("/v2/user"), { client_user_id: clientUserId }))
      .pipe(Effect.mapError(errorOf))

    if (response.status === 400) {
      const exists = yield* HttpClientResponse.schemaBodyJson(UserExists)(response).pipe(
        Effect.orElseSucceed(() => undefined)
      )

      if (exists) return exists.detail.user_id
    }

    if (response.status >= 400) return yield* failure(response)

    const user = yield* HttpClientResponse.schemaBodyJson(User)(response).pipe(Effect.mapError(errorOf))

    return user.user_id
  })

  const searchMarkers = Effect.fn("Junction.searchMarkers")(function* (search: MarkerSearch) {
    const params: Array<[string, string]> = search.name === undefined ? [] : [["name", search.name]]

    for (const lab of search.labs ?? []) params.push(["lab_id", String(LABS[lab])])

    if (search.aLaCarte !== undefined) params.push(["a_la_carte_enabled", String(search.aLaCarte)])

    if (search.includePricing) params.push(["include_pricing", "true"])
    params.push(["page", String(search.page ?? 1)], ["size", String(search.size ?? 50)])

    return yield* send(
      retrying,
      HttpClientRequest.get("/v3/lab_tests/markers").pipe(HttpClientRequest.setUrlParams(params)),
      MarkerPage
    )
  })

  return {
    searchMarkers,

    labTests: send(retrying, HttpClientRequest.get("/v3/lab_test"), LabTestPage).pipe(
      Effect.withSpan("Junction.labTests")
    ),

    areaInfo: (zip, radiusMiles, labs) =>
      send(
        retrying,
        HttpClientRequest.get("/v3/order/area/info").pipe(
          HttpClientRequest.setUrlParams([
            ["zip_code", zip],
            ["radius", String(radiusMiles)],
            ...labs.map((lab): [string, string] => ["labs", lab])
          ])
        ),
        AreaInfo
      ).pipe(Effect.withSpan("Junction.areaInfo")),

    pscAvailability: (lab, zip, radiusMiles) =>
      send(
        retrying,
        HttpClientRequest.post("/v3/order/psc/appointment/availability").pipe(
          HttpClientRequest.setUrlParams({ lab, zip_code: zip, radius: String(radiusMiles) })
        ),
        Availability
      ).pipe(
        Effect.catchIf(
          (error) => error.status === 404,
          () => Effect.succeed<Availability>({ slots: [], timezone: null })
        ),
        Effect.withSpan("Junction.pscAvailability")
      ),

    estimatePricing: (providerIds, state) =>
      send(
        retrying,
        json(HttpClientRequest.post("/v3/lab_test/estimate_order_set_pricing"), {
          order_sets: [{ add_on: { provider_ids: [...providerIds] } }],
          modality: "walk_in_test",
          us_state: state
        }),
        PricingEstimate
      ).pipe(Effect.withSpan("Junction.estimatePricing")),

    createUser,

    createOrder: (request) =>
      send(
        retrying,
        json(
          HttpClientRequest.post("/v3/order").pipe(
            HttpClientRequest.setHeader("X-Idempotency-Key", request.idempotencyKey)
          ),
          {
            user_id: request.userId,
            collection_method: "walk_in_test",
            billing_type: "client_bill",
            order_set: { add_on: { provider_ids: [...request.providerIds] } },
            patient_details: {
              first_name: request.patient.firstName,
              last_name: request.patient.lastName,
              dob: request.patient.dob,
              gender: request.patient.gender,
              phone_number: request.patient.phone,
              email: request.patient.email
            },
            patient_address: {
              first_line: request.address.firstLine,
              ...(request.address.secondLine ? { second_line: request.address.secondLine } : {}),
              city: request.address.city,
              state: request.address.state,
              zip: request.address.zip,
              country: "US"
            },
            consents: CONSENTS.map((consentType) => ({
              consentType,
              timeOfConsent: request.consents[consentType]
            }))
          }
        ),
        OrderEnvelope
      ).pipe(
        Effect.map((envelope) => envelope.order),
        Effect.withSpan("Junction.createOrder")
      ),

    getOrder: (orderId) =>
      send(retrying, HttpClientRequest.get(order(orderId)), Order).pipe(Effect.withSpan("Junction.getOrder")),

    cancelOrder: (orderId) =>
      send(client, HttpClientRequest.post(`${order(orderId)}/cancel`), OrderEnvelope).pipe(
        Effect.map((envelope) => envelope.order),
        Effect.withSpan("Junction.cancelOrder")
      ),

    bookAppointment: (orderId, bookingKey) =>
      send(
        client,
        json(HttpClientRequest.post(`${order(orderId)}/psc/appointment/book`), { booking_key: bookingKey }),
        Appointment
      ).pipe(Effect.withSpan("Junction.bookAppointment")),

    getAppointment: (orderId) =>
      send(retrying, HttpClientRequest.get(`${order(orderId)}/psc/appointment`), Appointment).pipe(
        Effect.withSpan("Junction.getAppointment")
      ),

    rescheduleAppointment: (orderId, bookingKey) =>
      send(
        client,
        json(HttpClientRequest.patch(`${order(orderId)}/psc/appointment/reschedule`), { booking_key: bookingKey }),
        Appointment
      ).pipe(Effect.withSpan("Junction.rescheduleAppointment")),

    cancellationReasons: send(
      retrying,
      HttpClientRequest.get("/v3/order/psc/appointment/cancellation-reasons"),
      CancellationReasons
    ).pipe(Effect.withSpan("Junction.cancellationReasons")),

    cancelAppointment: (orderId, reasonId, note) =>
      send(
        client,
        json(HttpClientRequest.patch(`${order(orderId)}/psc/appointment/cancel`), {
          cancellationReasonId: reasonId,
          ...(note === undefined ? {} : { note })
        }),
        Appointment
      ).pipe(Effect.withSpan("Junction.cancelAppointment")),

    requisitionPdf: (orderId) =>
      pdf(retrying, `${order(orderId)}/requisition/pdf`).pipe(Effect.withSpan("Junction.requisitionPdf")),

    results: (orderId) =>
      send(retrying, HttpClientRequest.get(`${order(orderId)}/result`), Results).pipe(
        Effect.withSpan("Junction.results")
      ),

    resultPdf: (orderId) => pdf(retrying, `${order(orderId)}/result/pdf`).pipe(Effect.withSpan("Junction.resultPdf")),

    simulate: (orderId, finalStatus, simulation = {}) =>
      execute(
        client,
        json(
          HttpClientRequest.post(`${order(orderId)}/test`).pipe(
            HttpClientRequest.setUrlParams({ final_status: finalStatus })
          ),
          { ...simulation }
        )
      ).pipe(Effect.asVoid, Effect.mapError(errorOf), Effect.withSpan("Junction.simulate"))
  } satisfies JunctionClient
})

export class Junction extends Context.Service<Junction, JunctionClient>()("bloodwork/Junction") {
  /** Needs `JunctionConfig` and an `HttpClient` (`FetchHttpClient.layer` on Workers and Bun). */
  static readonly make = make

  static readonly layer = Layer.effect(this, this.make)
}
