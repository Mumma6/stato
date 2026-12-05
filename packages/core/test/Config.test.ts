import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeConfig } from "../src/index.js"

it.effect("reports unknown configuration fields instead of silently ignoring misspellings", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        { value: { site: { title: "Docs" }, navigaton: [] }, field: "navigaton" },
        { value: { site: { title: "Docs", adress: "https://example.com" } }, field: "adress" },
        {
          value: {
            site: { title: "Docs" },
            navigation: [{ title: "Learn", pages: ["/"], pagez: [] }],
          },
          field: "pagez",
        },
      ],
      ({ value, field }) => {
        return decodeConfig(value).pipe(
          Effect.flip,
          Effect.tap((failure) => {
            return Effect.sync(() => {
              assert.include(failure.message, field)
            })
          }),
        )
      },
    )
    const valid = yield* decodeConfig({
      site: { title: "Docs" },
      navigationTitles: { "/": "Home" },
    })
    assert.strictEqual(valid.navigationTitles["/"], "Home")
    assert.isTrue(valid.search)
  })
})
