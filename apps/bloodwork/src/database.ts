// The D1 database (`DB`, bindings.ts) as Effect SQL: `Database` is a `SqlClient` (`sql` tagged templates) with D1's
// atomic `batch`. A write that may run alone or in a batch is a `Write`, run by `write` or `batch`. The Worker and the
// order pool both bind it. Under `alchemy dev` each hosts a D1 simulator over the same SQLite file, so a statement can
// meet the other's lock (`SQLITE_BUSY`, `Failed to get session commit token`): there, a locked statement is retried.
import { D1Client } from "@effect/sql-d1"
import { Context, Effect, Layer, Schedule, Stream } from "effect"
import { D1 } from "effect-cf"
import { Reactivity } from "effect/reactivity"
import { SqlClient, type SqlConnection, SqlError, Statement } from "effect/sql"
import { DevMode } from "./mode.ts"

/** The `DB` binding, as effect-cf reads it from the Worker's environment. */
const Binding = D1.make("BloodworkDb", { binding: "DB" })

export type Sql = SqlClient.SqlClient & Pick<D1Client.D1Client, "batch">

const LOCKED = /SQLITE_BUSY|database is locked|session commit token/

/** The error and every cause in its chain. */
const causes = (error: Error): ReadonlyArray<Error> =>
  error.cause instanceof Error ? [error, ...causes(error.cause)] : [error]

/** Whether `error`, or anything it was caused by, is the local simulator's lock. */
const locked = (error: SqlError.SqlError) => causes(error).some((cause) => LOCKED.test(cause.message))

/** Retries a statement the other simulator's lock refused: 7 more tries over about 3 seconds. */
const unlocked = <A>(effect: Effect.Effect<A, SqlError.SqlError>) =>
  Effect.retry(effect, { schedule: Schedule.exponential("100 millis", 1.5), times: 7, while: locked })

/** A failed D1 call as Effect SQL's error, as @effect/sql-d1 reports one. */
const failed = (cause: unknown) =>
  new SqlError.SqlError({ reason: new SqlError.UnknownError({ cause, message: "Failed to execute statement" }) })

/** One statement's rows, straight from the binding (dev only, so unprepared and uncached). */
const rows = (db: D1Database, sql: string, params: ReadonlyArray<unknown>) =>
  unlocked(
    Effect.tryPromise({
      try: () =>
        db
          .prepare(sql)
          .bind(...params)
          .all(),
      catch: failed
    })
  )

/** One statement's values, column by column. */
const values = (db: D1Database, sql: string, params: ReadonlyArray<unknown>) =>
  unlocked(
    Effect.tryPromise({
      try: () =>
        db
          .prepare(sql)
          .bind(...params)
          .raw(),
      catch: failed
    })
  )

/**
 * A client of `db` with every statement and batch retried while locked: a connection of its own over the binding (the
 * driver's isn't reachable: D1 has no transactions, so its `reserve` dies), and the driver's batch retried.
 */
const retrying = Effect.fn("Database.retrying")(function* (db: D1Database, client: Sql) {
  const connection: SqlConnection.Connection = {
    execute: (sql, params, transformRows) =>
      Effect.map(rows(db, sql, params), ({ results }) => (transformRows ? transformRows(results) : results)),
    executeUnprepared: (sql, params, transformRows) =>
      Effect.map(rows(db, sql, params), ({ results }) => (transformRows ? transformRows(results) : results)),
    executeRaw: (sql, params) => rows(db, sql, params),
    executeValues: (sql, params) => values(db, sql, params),
    executeValuesUnprepared: (sql, params) => values(db, sql, params),
    executeStream: () => Stream.die("executeStream not implemented")
  }

  const sql = yield* SqlClient.make({
    driver: "d1",
    acquirer: Effect.succeed(connection),
    compiler: Statement.makeCompilerSqlite(),
    spanAttributes: [["db.system.name", "sqlite"]],
    transactionAcquirer: Effect.die("transactions are not supported in D1")
  })

  const batch: Sql["batch"] = (statements) => unlocked(client.batch(statements))

  return Object.assign(sql, { batch })
})

export class Database extends Context.Service<Database, Sql>()("bloodwork/Database") {
  static readonly make = Effect.gen(function* () {
    const db = yield* Binding
    const client = yield* D1Client.make({ db })

    return (yield* DevMode) ? yield* retrying(db, client) : client
  })

  /** Needs `DevMode` and effect-cf's `WorkerEnvironment`. */
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide([Binding.layer, Reactivity.layer]))
}

/** A write, run alone (`write`) or with others in one atomic D1 batch (`batch`). */
export type Write = (sql: Sql) => Statement.Statement<object>

/** Runs one write. */
export const write = Effect.fn("Database.write")(function* (statement: Write) {
  return yield* statement(yield* Database)
})

/** Runs the writes as one D1 batch: all of them or none. */
export const batch = Effect.fn("Database.batch")(function* (statements: ReadonlyArray<Write>) {
  const sql = yield* Database

  return yield* sql.batch(statements.map((statement) => statement(sql)))
})
