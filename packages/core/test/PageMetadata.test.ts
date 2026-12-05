import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { decodePageMetadata, InvalidPageMetadata } from "../src/PageMetadata.js"

it.effect("normalizes the title and preserves the description", () => {
  return Effect.gen(function* () {
    const page = yield* decodePageMetadata("guide.md", {
      title: "  Getting started  ",
      description: "Install the local tools.",
    })

    assert.deepEqual(page, { title: "Getting started", description: "Install the local tools." })
  })
})

it.effect("accepts a page with only a title", () => {
  return Effect.gen(function* () {
    const page = yield* decodePageMetadata("guide.md", { title: "Guide" })

    assert.deepEqual(page, { title: "Guide" })
  })
})

it.effect("reports the source and schema issue for invalid fields", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        ["title", {}],
        ["title", { title: " \t" }],
        ["title", { title: 12 }],
        ["description", { title: "Guide", description: false }],
        ["layout", { title: "Guide", layout: "unknown" }],
      ] as const,
      Effect.fnUntraced(function* ([field, input]) {
        const error = yield* Effect.flip(decodePageMetadata("content/guide.md", input))

        assert.instanceOf(error, InvalidPageMetadata)
        assert.strictEqual(error.source, "content/guide.md")
        assert.instanceOf(error.cause, Schema.SchemaError)
        assert.include(error.cause.message, field)
      }),
    )
  })
})
