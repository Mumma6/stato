import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { compileSite } from "../src/compile.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const canonical = "connect-understand-improve-memory-verify-changes"
const legacy = "connect--understand--improve-memory--verify-changes"

it.effect("publishes legacy heading links and reports conflicting or missing targets", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-heading-aliases-")
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(join(root, "example.ts"), "export const example = 1")
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default { site: { title: "Migration" }, enhanceContent: false, search: false }',
    )
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      `---\ntitle: Index\n---\n[Legacy](./guide.md#${legacy})`,
    )

    const writeGuide = (aliases: string) => {
      return fileSystem.writeFileString(
        join(root, "content/guide.md"),
        [
          "---",
          "title: Guide",
          `headingAliases: ${aliases}`,
          "---",
          "## Connect → Understand → Improve Memory → Verify Changes",
          "",
          `[Legacy](#${legacy})`,
          "",
          '```ts source="example.ts"',
          "```",
          "",
          "## Another heading",
        ].join("\n"),
      )
    }

    yield* writeGuide(`${legacy}=${canonical}, older-name=${canonical}`)
    const snapshot = yield* compileSite(root)
    const page = snapshot.assets.find((asset) => {
      return asset.fileName === "guide/index.html"
    })
    const home = snapshot.assets.find((asset) => {
      return asset.fileName === "index.html"
    })

    const { document } = yield* windowFor(page?.html ?? "")
    const heading = document.getElementById(canonical)
    assert.equal(heading?.tagName, "H2")
    assert.strictEqual(document.getElementById(legacy)?.closest("h2"), heading)
    assert.strictEqual(document.getElementById("older-name")?.closest("h2"), heading)
    assert.include(home?.html ?? "", `href="/guide/#${legacy}"`)
    assert.include(page?.html ?? "", `href="/guide/#${legacy}"`)

    yield* Effect.forEach(
      [
        [`another-heading=${canonical}`, "collides with an existing anchor"],
        [`${legacy}=${canonical}, ${legacy}=another-heading`, "collides with an existing anchor"],
        [`content=${canonical}`, "collides with an existing anchor"],
        [`${legacy}=missing`, "targets missing heading"],
      ] as const,
      ([aliases, message]) => {
        return Effect.gen(function* () {
          yield* writeGuide(aliases)
          const failure = yield* compileSite(root).pipe(Effect.flip)
          assert.include(failure.message, "guide.md")
          assert.include(failure.message, message)
        })
      },
    )
  }).pipe(Effect.provide(testLayer))
})
