import { createServer } from "node:net"
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import { assert } from "@effect/vitest"
import { Effect, Schedule, Stream } from "effect"
import { HttpClient } from "effect/http"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

export const runProcess = Effect.fn("test.runProcess")(function* (
  root: string,
  executable: string,
  parameters: ReadonlyArray<string>,
  expectedExitCode = 0,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const child = yield* spawner.spawn(ChildProcess.make(executable, parameters, { cwd: root }))
  const [output, code] = yield* Effect.all(
    [child.all.pipe(Stream.decodeText(), Stream.mkString), child.exitCode],
    { concurrency: "unbounded" },
  )

  assert.strictEqual(Number(code), expectedExitCode, output)

  return output
})

export const freePort = Effect.acquireUseRelease(
  Effect.sync(() => {
    return createServer()
  }),
  (server) => {
    return Effect.callback<number, Error>((resume) => {
      server.once("error", (error) => {
        resume(Effect.fail(error))
      })
      server.listen(0, "localhost", () => {
        const address = server.address()

        resume(
          address !== null && typeof address !== "string"
            ? Effect.succeed(address.port)
            : Effect.fail(new Error("No local port assigned")),
        )
      })
    })
  },
  (server) => {
    return Effect.callback<void>((resume) => {
      server.close(() => {
        resume(Effect.void)
      })
    })
  },
)

/** Consume each response before releasing its scoped native HTTP agent. */
export const readResponse = Effect.fn("test.readResponse")(function* (url: string) {
  const response = yield* HttpClient.get(url)
  const body = yield* response.text

  return { status: response.status, body }
}, Effect.provide(NodeHttpClient.layerNodeHttp))

export const readPage = Effect.fn("test.readPage")(function* (
  url: string,
  expected: string,
  excluded?: string,
) {
  return yield* readResponse(url).pipe(
    Effect.map((response) => {
      return response.body
    }),
    Effect.filterOrFail((html) => {
      return html.includes(expected) && (excluded === undefined || !html.includes(excluded))
    }),
    Effect.retry(Schedule.spaced("100 millis")),
    Effect.timeout("15 seconds"),
  )
})

/** Exercise the installed binary in another process, never imported workspace code. */
export const withServer = Effect.fn("test.withArchiveServer")(function* <Failure, Requirements>(
  root: string,
  command: "dev" | "preview",
  port: number,
  verify: Effect.Effect<void, Failure, Requirements>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const child = yield* spawner.spawn(
    ChildProcess.make(
      process.execPath,
      ["./node_modules/@stato/cli/bin/stato.js", command, "--port", String(port)],
      {
        cwd: root,
        extendEnv: true,
        env: { NODE_PATH: "", NODE_OPTIONS: "" },
      },
    ),
  )

  yield* child.all.pipe(Stream.runDrain, Effect.forkScoped)
  yield* verify
  yield* child.kill({ killSignal: "SIGINT" })
  const code = yield* child.exitCode.pipe(Effect.timeout("10 seconds"))

  assert.strictEqual(Number(code), 130)
})
