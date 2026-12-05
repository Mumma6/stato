import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { build } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer } from "./fixtures.js"

it.effect("rejects all-draft production output while preserving draft preview and recovery", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-draft-publication-")

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Draft project"},search:false}',
    )
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Work in progress\ndraft: true\n---\n## Draft content",
    )
    const failure = yield* Effect.flip(compileSite(root))

    expect(failure.message).toContain(root)
    expect(failure.message).toContain("No published documentation pages")
    expect(failure.message).toContain("draft: false")
    const development = yield* compileSite(root, {}, true)

    expect(development.index.documents).toHaveLength(1)
    expect(development.assets[0]?.html).toContain("Draft · Development preview")
    const built = yield* Effect.flip(
      Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      }),
    )

    expect(String(built.cause)).toContain("No published documentation pages")
    expect(yield* fileSystem.exists(join(root, "dist/404.html"))).toBe(false)
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Published\ndraft: false\n---\nReady to read",
    )
    const recovered = yield* compileSite(root)

    expect(recovered.index.documents).toHaveLength(1)
    expect(recovered.assets[0]?.html).toContain("Ready to read")
  }).pipe(Effect.provide(testLayer))
})

it.effect("applies the same publication requirement to a reference-only site", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-reference-publication-")
    const source = fileURLToPath(import.meta.resolve("effect"))

    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"References"},references:"references.ts"}',
    )
    yield* fileSystem.writeFileString(
      join(root, "references.ts"),
      `import {Schema} from ${JSON.stringify(source)}; export default {schemas:[{name:"Draft",title:"Draft",route:"/draft/",schema:Schema.String,draft:true}]}`,
    )
    const failure = yield* Effect.flip(compileSite(root))

    expect(failure.message).toContain("No published documentation pages")
    const development = yield* compileSite(root, {}, true)

    expect(development.index.documents).toHaveLength(1)
    expect(development.assets[0]?.html).toContain("Draft · Development preview")
    yield* fileSystem.writeFileString(
      join(root, "references.ts"),
      `import {Schema} from ${JSON.stringify(source)}; export default {schemas:[{name:"Published",title:"Published",route:"/reference/",schema:Schema.String}]}`,
    )
    const recovered = yield* compileSite(root)

    expect(recovered.index.documents).toHaveLength(1)
    expect(recovered.assets[0]?.fileName).toBe("reference/index.html")
  }).pipe(Effect.provide(testLayer))
})
