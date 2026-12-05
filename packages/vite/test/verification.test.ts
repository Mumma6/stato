import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { build } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer } from "./fixtures.js"

const guide = (expression: string) => {
  return `---\ntitle: Examples\n---\n\n\`\`\`ts import.meta.vitest\n${expression}\n\`\`\`\n`
}

it.effect(
  "requires selected examples to pass type and runtime checks before output, while development stays non-executing",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-build-verification-")
      yield* fileSystem.symlink(
        fileURLToPath(new URL("../node_modules", import.meta.resolve("@stato/docgen"))),
        join(root, "node_modules"),
      )
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        join(root, "tsconfig.json"),
        '{"compilerOptions":{"strict":true,"module":"NodeNext","moduleResolution":"NodeNext","target":"ES2024","skipLibCheck":true,"types":[]}}',
      )
      const plugin = createRequire(import.meta.resolve("@stato/docgen")).resolve(
        "@effect/doctest/Plugin",
      )
      yield* fileSystem.writeFileString(
        join(root, "vitest.config.ts"),
        `import {plugin} from ${JSON.stringify(plugin)}; export default {plugins:[plugin()],test:{includeSource:["content/**/*.md","unselected.ts"]}}`,
      )
      yield* fileSystem.writeFileString(
        join(root, "unselected.ts"),
        '/**\n * ```ts import.meta.vitest\n * 1 // => 999\n * ```\n */\nthrow new Error("Unselected source must never execute")',
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Verified"},search:false,enhanceContent:false,verification:{sources:["content/index.md"],tsconfig:"tsconfig.json",vitestConfig:"vitest.config.ts"}}',
      )
      yield* fileSystem.writeFileString(join(root, "content/index.md"), guide("1 + 1 // => 2"))

      const snapshot = yield* compileSite(root)
      assert.strictEqual(snapshot.assets.length, 1)
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        guide("const value: string = 42"),
      )
      const invalidType = yield* Effect.flip(compileSite(root))
      assert.include(invalidType.message, "TS2322")
      assert.include(invalidType.message, "index.md")
      yield* fileSystem.writeFileString(join(root, "content/index.md"), guide("1 + 1 // => 99"))
      const invalidRuntime = yield* Effect.flip(compileSite(root))
      assert.include(invalidRuntime.message, "index.md")
      assert.include(invalidRuntime.message, "failed")
      yield* Effect.result(
        Effect.tryPromise(() => {
          return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
        }),
      )
      assert.isFalse(yield* fileSystem.exists(join(root, "dist/index.html")))
      assert.strictEqual((yield* compileSite(root, {}, true)).assets.length, 1)
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Unmarked\n---\nOrdinary prose",
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "No marked examples")
      yield* fileSystem.writeFileString(join(root, "content/index.md"), guide("1 + 1 // => 2"))
      yield* fileSystem.writeFileString(
        join(root, "vitest.config.ts"),
        'export default {test:{includeSource:["content/**/*.md"]}}',
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "doctest")
    }).pipe(Effect.provide(testLayer))
  },
  60000,
)
