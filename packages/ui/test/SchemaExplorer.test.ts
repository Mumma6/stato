import { assert, it } from "@effect/vitest"
import { englishEnhancementMessages } from "@stato/core"
import { Effect, Ref, Schema } from "effect"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { vi } from "vitest"
import { makeSchemaExplorerComponent } from "../src/SchemaExplorer.js"
import { schemaExplorer } from "../src/SchemaFormDefinition.js"

it.effect(
  "opens on request, validates with original checks, announces errors and resets optional nested fields",
  () => {
    return Effect.gen(function* () {
      const predicate = vi.fn((value: string) => {
        return value.length >= 2
      })
      const schema = Schema.Struct({
        name: Schema.String.check(
          Schema.makeFilter(predicate, { expected: "At least two characters" }),
        ).annotate({ description: "The display name." }),
        enabled: Schema.Boolean,
        details: Schema.optionalKey(Schema.Struct({ city: Schema.String })),
      })
      const play = yield* HtmlPlay.make(
        makeSchemaExplorerComponent(schemaExplorer(schema), {
          ...englishEnhancementMessages,
          validateInput: "Kontrollera",
          schemaValid: "Giltig indata.",
        }),
        {
          title: "Create user",
        },
      )
      assert.strictEqual(predicate.mock.calls.length, 0)
      yield* play.click(HtmlLocator.role("button", { name: "Try this schema" }))
      assert.strictEqual(predicate.mock.calls.length, 0)
      yield* play.expect(Locator.text("The display name.")).toExist()
      yield* play.type(HtmlLocator.label("name"), "a")
      yield* play.click(HtmlLocator.role("button", { name: "Kontrollera" }))
      yield* play.expect(HtmlLocator.role("status")).toHaveAttribute("data-status", "invalid")
      yield* play.expect(HtmlLocator.label("name")).toHaveAttribute("aria-invalid", "true")
      yield* play.type(HtmlLocator.label("name"), "Alice")
      yield* play.click(HtmlLocator.role("checkbox", { name: "enabled" }))
      yield* play.click(HtmlLocator.role("checkbox", { name: "Include details" }))
      yield* play.type(HtmlLocator.label("details.city"), "Stockholm")
      yield* play.click(HtmlLocator.role("button", { name: "Kontrollera" }))
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Giltig indata.")
      yield* play.click(HtmlLocator.role("button", { name: "Reset" }))
      yield* play.expect(HtmlLocator.label("name")).toHaveValue("")
    }).pipe(Effect.provide(TestHost.layer()))
  },
)

it.effect(
  "recovers from validator defects without losing the form or exposing exception details",
  () => {
    return Effect.gen(function* () {
      const original = schemaExplorer(Schema.String)
      const attempts = yield* Ref.make(0)
      const definition = {
        ...original,
        validate: (input: unknown) => {
          return Effect.gen(function* () {
            const attempt = yield* Ref.getAndUpdate(attempts, (value) => {
              return value + 1
            })

            if (attempt === 0) {
              return yield* Effect.die("Private exception details")
            }

            return yield* original.validate(input)
          })
        },
      }
      const play = yield* HtmlPlay.make(makeSchemaExplorerComponent(definition), { title: "Text" })
      yield* play.click(HtmlLocator.role("button", { name: "Try this schema" }))
      yield* play.type(HtmlLocator.label("Value"), "Example")
      yield* play.click(HtmlLocator.role("button", { name: "Validate input" }))
      yield* play
        .expect(HtmlLocator.role("status"))
        .toHaveText("The validator could not complete. Check the browser-safe Schema definition.")
      yield* play.click(HtmlLocator.role("button", { name: "Validate input" }))
      yield* play.expect(HtmlLocator.role("status")).toHaveText("Valid input.")
    }).pipe(Effect.provide(TestHost.layer()))
  },
)

it.effect("times out asynchronous validation and restores editable controls", () => {
  return Effect.gen(function* () {
    const definition = {
      ...schemaExplorer(Schema.String),
      validate: () => {
        return Effect.never
      },
    }
    const play = yield* HtmlPlay.make(makeSchemaExplorerComponent(definition), { title: "Slow" })
    yield* play.click(HtmlLocator.role("button", { name: "Try this schema" }))
    yield* play.click(HtmlLocator.role("button", { name: "Validate input" }))
    yield* play.expect(HtmlLocator.role("button", { name: "Validating…" })).toBeDisabled()
    yield* TestClock.adjust("3 seconds")
    yield* play.expect(HtmlLocator.role("status")).toHaveAttribute("data-status", "invalid")
    yield* play.click(HtmlLocator.role("button", { name: "Reset" }))
    yield* play.expect(HtmlLocator.label("Value")).toHaveValue("")
  }).pipe(Effect.provide(TestHost.layer()))
})
