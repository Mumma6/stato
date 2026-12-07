import { assert, it } from "@effect/vitest"
import { englishEnhancementMessages } from "@stato/core"
import { Effect, Ref, Schema } from "effect"
import { FetchHttpClient } from "effect/http"
import { HttpApi, HttpApiClient, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { vi } from "vitest"
import { makeHttpApiExplorer } from "../src/HttpApiExplorer.js"
import { httpApiExplorer } from "../src/HttpApiExplorerDefinition.js"

const Input = Schema.Struct({ name: Schema.String.check(Schema.isMinLength(2)) })
const Api = HttpApi.make("Test").add(
  HttpApiGroup.make("users").add(
    HttpApiEndpoint.post("create", "/users", { payload: Input, success: Input }),
  ),
)
const definition = httpApiExplorer({
  target: "http://localhost:4174/api",
  input: Input,
  execute: (payload) => {
    return Effect.gen(function* () {
      const client = yield* HttpApiClient.make(Api)

      return yield* client.users.create({ payload })
    })
  },
})

it.effect(
  "sends only on explicit submit, reuses original validation and official client, and renders responses as text",
  () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => {
      return Effect.runPromise(Effect.succeed(Response.json({ name: "<script>test</script>" })))
    })
    return Effect.gen(function* () {
      const play = yield* HtmlPlay.make(makeHttpApiExplorer(definition), { title: "users.create" })
      yield* play.click(HtmlLocator.role("button", { name: "Try this endpoint" }))
      assert.strictEqual(fetch.mock.calls.length, 0)
      yield* play.type(HtmlLocator.label("name"), "a")
      yield* play.click(HtmlLocator.role("button", { name: "Send request" }))
      assert.strictEqual(fetch.mock.calls.length, 0)
      yield* play.type(HtmlLocator.label("name"), "Alice")
      assert.strictEqual(fetch.mock.calls.length, 0)
      yield* play.click(HtmlLocator.role("button", { name: "Send request" }))
      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("Request completed and response matched the contract.")
      yield* play
        .expect(HtmlLocator.role("region", { name: "Response body" }))
        .toHaveText('{"name":"<script>test</script>"}')
      assert.strictEqual(fetch.mock.calls.length, 1)
      assert.strictEqual(String(fetch.mock.calls[0]?.[0]), "http://localhost:4174/api/users")
      assert.strictEqual(fetch.mock.calls[0]?.[1]?.credentials, "omit")
      assert.strictEqual(fetch.mock.calls[0]?.[1]?.redirect, "error")
      yield* play.click(HtmlLocator.role("button", { name: "Reset" }))
      yield* play.expect(HtmlLocator.label("name")).toHaveValue("")
    }).pipe(Effect.provide(TestHost.layer()), Effect.provideService(FetchHttpClient.Fetch, fetch))
  },
)

const fetchResponse: typeof globalThis.fetch = () => {
  return Effect.runPromise(Effect.succeed(Response.json({ name: "Alice" })))
}

it.effect("cancels a pending command and allows a new submission", () => {
  return Effect.gen(function* () {
    const attempts = yield* Ref.make(0)
    const cancelled = yield* Ref.make(false)
    const pending = {
      ...definition,
      run: () => {
        return Ref.getAndUpdate(attempts, (count) => {
          return count + 1
        }).pipe(
          Effect.flatMap((attempt) => {
            return attempt === 0
              ? Effect.never.pipe(
                  Effect.onInterrupt(() => {
                    return Ref.set(cancelled, true)
                  }),
                )
              : definition.run({ name: "Alice" })
          }),
        )
      },
    }
    const play = yield* HtmlPlay.make(
      makeHttpApiExplorer(pending, {
        ...englishEnhancementMessages,
        cancelRequest: "Avbryt anrop",
        requestCancelled: "Anropet avbröts.",
      }),
      { title: "users.create" },
    )
    yield* play.click(HtmlLocator.role("button", { name: "Try this endpoint" }))
    yield* play.type(HtmlLocator.label("name"), "Alice")
    yield* play.click(HtmlLocator.role("button", { name: "Send request" }))
    yield* play.click(HtmlLocator.role("button", { name: "Avbryt anrop" }))
    assert.isTrue(yield* Ref.get(cancelled))
    yield* play.expect(HtmlLocator.role("status")).toHaveText("Anropet avbröts.")
    yield* play.click(HtmlLocator.role("button", { name: "Send request" }))
    yield* play
      .expect(HtmlLocator.role("status"))
      .toHaveText("Request completed and response matched the contract.")
    yield* TestClock.adjust("10 seconds")
  }).pipe(
    Effect.provide(TestHost.layer()),
    Effect.provideService(FetchHttpClient.Fetch, fetchResponse),
  )
})
