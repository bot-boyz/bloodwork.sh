// What can go wrong, as tagged errors: `Refusal`, a call the caller can fix (a tool's `isError` result, or a notice on
// the page), `PromiseFailure`, a rejection from code outside our Effect code, and `BodyError`, a request body that
// couldn't be read. D1's own failures are Effect SQL's `SqlError`, and Junction's `JunctionError` (src/junction.ts).
import { Effect, Schema } from "effect"

/**
 * A call an agent may make next, with only the arguments this answer already holds (a quote's id, a site, a ZIP, a
 * lab). `why` says what that call does or shows: a fact, never an instruction.
 */
export const Next = Schema.Struct({
  tool: Schema.String,
  args: Schema.optionalKey(Schema.JsonObject),
  why: Schema.String
})

export type Next = typeof Next.Type

/** Every refusal's code: one per thing the caller can fix, plus Junction's and our own faults. */
export const ERROR_CODES = [
  "invalid_arguments",
  "unserved_state",
  "location_needed",
  "no_centers_nearby",
  "unknown_test_code",
  "test_needs_answers",
  "no_single_lab",
  "unpriced",
  "lab_not_offered",
  "slot_lab_mismatch",
  "slot_unavailable",
  "no_slot",
  "quote_not_found",
  "quote_expired",
  "quote_ordered",
  "patient_immutable",
  "consent_missing",
  "patient_underage",
  "invalid_dob",
  "not_ordered",
  "order_locked",
  "not_booked",
  "results_not_shared",
  "results_pending",
  "upstream_rejected",
  "upstream_unavailable",
  "internal"
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

/** A refused tool call's `structuredContent`. */
export const ToolError = Schema.Struct({
  error: Schema.Struct({
    code: Schema.Literals(ERROR_CODES),
    message: Schema.String.annotate({ description: "What is wrong." }),
    guidance: Schema.String.annotate({ description: "The ways to fix it." }),
    retryable: Schema.Boolean.annotate({ description: "Whether the same call, unchanged, may succeed later." }),
    details: Schema.JsonObject.annotate({ description: "What the fix needs." })
  }),
  next: Schema.optionalKey(Schema.Array(Next))
})

/** The codes whose call may succeed later as it is. */
const RETRYABLE: ReadonlySet<ErrorCode> = new Set(["internal", "upstream_unavailable", "results_pending"])

/**
 * A refusal the caller can fix: an `isError` tool result whose `structuredContent` is `ToolError`, or a notice on the
 * page (which shows only `message`). Its wording states facts and options, never commands. Made with `refusal`.
 */
export class Refusal extends Schema.TaggedError<Refusal>()("Refusal", {
  code: Schema.Literals(ERROR_CODES),
  message: Schema.String,
  guidance: Schema.String,
  details: Schema.JsonObject,
  retryable: Schema.Boolean,
  next: Schema.optionalKey(Schema.Array(Next))
}) {
  /** As a tool result's `structuredContent`. */
  get result(): typeof ToolError.Type {
    return {
      error: {
        code: this.code,
        message: this.message,
        guidance: this.guidance,
        retryable: this.retryable,
        details: this.details
      },
      ...(this.next?.length ? { next: this.next } : {})
    }
  }
}

/** A `Refusal` for `code`: no guidance or details unless given, retryable when its code is. */
export const refusal = (
  code: ErrorCode,
  message: string,
  options: {
    readonly guidance?: string
    readonly details?: Schema.JsonObject
    readonly retryable?: boolean
    readonly next?: ReadonlyArray<Next>
  } = {}
) =>
  new Refusal({
    code,
    message,
    guidance: options.guidance ?? "",
    details: options.details ?? {},
    retryable: options.retryable ?? RETRYABLE.has(code),
    ...(options.next ? { next: options.next } : {})
  })

/** A promise from code outside our Effect code (Start's renderer, src/session.ts) rejected. */
export class PromiseFailure extends Schema.TaggedError<PromiseFailure>()("PromiseFailure", {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

/** A request's body couldn't be read (the client went away mid-upload): the request fails as a 500 did. */
export class BodyError extends Schema.TaggedError<BodyError>()("BodyError", {
  message: Schema.String,
  cause: Schema.Defect()
}) {}

/** A request's (or a response's) body as text, or a `BodyError`. */
export const bodyText = (request: Body) =>
  Effect.tryPromise({
    try: () => request.text(),
    catch: (cause) => new BodyError({ message: "The request's body couldn't be read.", cause })
  })

/** The request's body as a form, or a `BodyError` (also when it isn't a form, as `formData()` refuses). */
export const bodyForm = (request: Request) =>
  Effect.tryPromise({
    try: () => request.formData(),
    catch: (cause) => new BodyError({ message: "The request's body isn't a form.", cause })
  })
