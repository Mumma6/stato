import { assert, it } from "@effect/vitest"
import { Effect, Fiber, Schema } from "effect"
import { FetchHttpClient, HttpClient } from "effect/http"
import { HttpApi, HttpApiClient, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { TestClock } from "effect/testing"
import { vi } from "vitest"
import { HttpApiExplorerDefinitions, httpApiExplorer } from "../src/HttpApiExplorerDefinition.js"

const Input = Schema.Struct({ name: Schema.String.check(Schema.isMinLength(2)) })
const Api = HttpApi.make("Test").add(
  HttpApiGroup.make("users").add(
    HttpApiEndpoint.post("create", "/users", { payload: Input, success: Input }),
  ),
)
const definition = httpApiExplorer({
  target: "http://localhost:4174",
  input: Input,
  execute: (payload) => {
    return Effect.gen(function* () {
      const client = yield* HttpApiClient.make(Api)

      return yield* client.users.create({ payload })
    })
  },
})

it.effect(
  "validates registry targets, input and response contracts without calling unselected code",
  () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => {
      return Effect.runPromise(Effect.succeed(Response.json({ unexpected: true }, { status: 201 })))
    })

    return Effect.gen(function* () {
      yield* Schema.decodeUnknownEffect(HttpApiExplorerDefinitions)({
        "http-api:Users": { "users.create": definition },
      })
      assert.throws(() => {
        return httpApiExplorer({
          target: "https://secret:token@example.com",
          input: Input,
          execute: () => {
            return Effect.succeed(null)
          },
        })
      })
      assert.strictEqual(fetch.mock.calls.length, 0)
      const invalid = yield* definition.run({ name: "a" })
      assert.isFalse(invalid.successful)
      assert.include(invalid.message, "name")
      assert.strictEqual(fetch.mock.calls.length, 0)
      const response = yield* definition.run({ name: "Alice" })
      assert.isFalse(response.successful)
      assert.strictEqual(response.status, 201)
      assert.include(response.body, "unexpected")
      assert.strictEqual(fetch.mock.calls.length, 1)
    }).pipe(Effect.provideService(FetchHttpClient.Fetch, fetch))
  },
)

it.effect(
  "bounds streamed responses before official decoding and preserves declared HTTP failures",
  () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => {
      return Effect.runPromise(Effect.succeed(new Response("x".repeat(65537))))
    })

    return Effect.gen(function* () {
      const large = yield* definition.run({ name: "Alice" })
      assert.isFalse(large.successful)
      assert.strictEqual(large.body, "")
      assert.include(large.message, "64 KiB")
      fetch.mockImplementation(() => {
        return Effect.runPromise(
          Effect.succeed(Response.json({ error: "Unavailable" }, { status: 503 })),
        )
      })
      const failed = yield* definition.run({ name: "Alice" })
      assert.strictEqual(failed.status, 503)
      assert.isFalse(failed.successful)
      assert.include(failed.body, "Unavailable")
    }).pipe(Effect.provideService(FetchHttpClient.Fetch, fetch))
  },
)

it.effect("times out pending requests and aborts their fetch signal", () => {
  const fetch = vi.fn<typeof globalThis.fetch>((_input, init) => {
    return Effect.runPromise(Effect.never, { signal: init?.signal ?? undefined })
  })

  return Effect.gen(function* () {
    const running = yield* Effect.forkChild(definition.run({ name: "Alice" }))
    yield* TestClock.adjust("10 seconds")
    const result = yield* Fiber.join(running)
    assert.isFalse(result.successful)
    assert.include(result.message, "timed out")
    assert.isTrue(fetch.mock.calls[0]?.[1]?.signal?.aborted)
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, fetch))
})

it.effect("refuses absolute request overrides and strips cookie and Authorization headers", () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() => {
    return Effect.runPromise(Effect.succeed(Response.json({ name: "Alice" })))
  })
  const direct = (url: string) => {
    return httpApiExplorer({
      target: "http://localhost:4174",
      input: Schema.Struct({}),
      execute: () => {
        return Effect.gen(function* () {
          const client = yield* HttpClient.HttpClient
          const response = yield* client.get(url, {
            headers: { authorization: "secret", cookie: "secret" },
          })

          return yield* response.json
        })
      },
    })
  }

  return Effect.gen(function* () {
    assert.isFalse((yield* direct("https://other.example/users").run({})).successful)
    assert.strictEqual(fetch.mock.calls.length, 0)
    yield* direct("/users").run({})
    assert.strictEqual(fetch.mock.calls.length, 1)
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers)
    assert.isFalse(headers.has("authorization"))
    assert.isFalse(headers.has("cookie"))
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, fetch))
})
