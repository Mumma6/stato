import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { routeFromPath } from "../src/Document.js"

it.effect("derives portable directory routes, including nested index pages", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        ["index.md", "/"],
        ["guide.md", "/guide/"],
        ["guide/index.md", "/guide/"],
        ["guide/setup.md", "/guide/setup/"],
      ] as const,
      Effect.fnUntraced(function* ([source, route]) {
        assert.strictEqual(yield* routeFromPath(source), route)
      }),
    )
    yield* Effect.forEach(
      ["../escape.md", "/absolute.md", "file.txt", "guide\\setup.md", "a//b.md", "a b.md"],
      Effect.fnUntraced(function* (source) {
        assert.strictEqual((yield* Effect.flip(routeFromPath(source))).source, source)
      }),
    )
  })
})
