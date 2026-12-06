import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { checkExamples } from "@stato/docgen/examples"
import { Array, Effect } from "effect"

it.effect(
  "type-checks the exact runnable Markdown and JSDoc examples",
  () => {
    return Effect.gen(function* () {
      const options = { tsconfig: fileURLToPath(new URL("../tsconfig.json", import.meta.url)) }

      const results = yield* Effect.forEach(
        ["../content/guides/verified-examples.md", "../fixtures/greeting.ts"],
        (source) => {
          return checkExamples(fileURLToPath(new URL(source, import.meta.url)), options)
        },
      )

      assert.deepEqual(
        Array.map(results, ({ count }) => {
          return count
        }),
        [2, 2],
      )
    }).pipe(Effect.provide(NodeServices.layer))
  },
  20000,
)
