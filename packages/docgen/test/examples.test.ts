import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { checkExamples } from "../src/examples.js"

it.effect(
  "checks actual source-relative imports, reports type failures at their fence and keeps checker modules in memory",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem

      const path = yield* Path.Path

      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-type-examples-" })

      const source = path.join(root, "guide.md")

      const options = { tsconfig: path.join(root, "tsconfig.json") }

      yield* fileSystem.writeFileString(path.join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        path.join(root, "helper.ts"),
        "export const add = (a:number,b:number) => a+b",
      )
      yield* fileSystem.writeFileString(
        options.tsconfig,
        '{"compilerOptions":{"strict":true,"module":"NodeNext","moduleResolution":"NodeNext","target":"ES2024","skipLibCheck":true,"types":[]},"include":["*.ts"]}',
      )
      yield* fileSystem.writeFileString(
        source,
        '# Example\n\n```ts import.meta.vitest\nimport {add} from "./helper.js"\nconst result:number=add(1,2)\nthrow new Error("type checking must never execute this")\n```',
      )
      assert.deepEqual(yield* checkExamples(source, options).pipe(Effect.scoped), { count: 1 })
      yield* fileSystem.writeFileString(
        source,
        "# Example\n\n```ts import.meta.vitest\nconst result:string=42\n```",
      )
      yield* fileSystem.remove(path.join(root, "helper.ts"))

      const failure = yield* Effect.flip(checkExamples(source, options).pipe(Effect.scoped))

      assert.include(failure.message, `${source}:3`)
      assert.include(failure.message, "TS2322")
      assert.strictEqual(failure.issues[0]?.snippetLine, 1)
      yield* fileSystem.writeFileString(
        source,
        "# Example\n\n```ts import.meta.vitest\nconst result:number=42\n```",
      )
      assert.deepEqual(yield* checkExamples(source, options), { count: 1 })
      assert.isFalse(
        Array.some(yield* fileSystem.readDirectory(root), (name) => {
          return name.startsWith(".stato-check-")
        }),
      )
    }).pipe(Effect.provide(NodeServices.layer))
  },
  20000,
)

it.effect(
  "official doctest runs Markdown and JSDoc at their original paths and reports intentionally failing examples",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem

      const path = yield* Path.Path

      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

      const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-doctest-" })

      yield* fileSystem.symlink(
        fileURLToPath(new URL("../node_modules", import.meta.url)),
        path.join(root, "node_modules"),
      )
      yield* fileSystem.writeFileString(path.join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        path.join(root, "helper.ts"),
        "export const add = (a:number,b:number) => a+b",
      )
      yield* fileSystem.writeFileString(
        path.join(root, "guide.md"),
        '# Example\n\n```ts import.meta.vitest\nimport {add} from "./helper.js"\nadd(1,2) // => 3\n```',
      )
      yield* fileSystem.writeFileString(
        path.join(root, "declaration.ts"),
        '/**\n * ```ts import.meta.vitest\n * 1 + 1 // => 2\n * ```\n */\nthrow new Error("The collector must not execute a source module")',
      )
      yield* fileSystem.writeFileString(
        path.join(root, "vitest.config.ts"),
        `import {plugin} from ${JSON.stringify(fileURLToPath(import.meta.resolve("@effect/doctest/Plugin")))}; export default {plugins:[plugin()],test:{include:[],includeSource:["*.md","declaration.ts"]}}`,
      )

      const run = Effect.fnUntraced(function* () {
        const child = yield* spawner.spawn(
          ChildProcess.make(
            process.execPath,
            [
              fileURLToPath(new URL("./vitest.mjs", import.meta.resolve("vitest/package.json"))),
              "run",
              "--config",
              "vitest.config.ts",
            ],
            { cwd: root },
          ),
        )

        const [output, code] = yield* Effect.all(
          [child.all.pipe(Stream.decodeText(), Stream.mkString), child.exitCode],
          { concurrency: "unbounded" },
        )

        return { output, code: Number(code) }
      })

      const passed = yield* run()

      assert.strictEqual(passed.code, 0, passed.output)
      assert.include(passed.output, "2 passed")
      yield* fileSystem.writeFileString(
        path.join(root, "guide.md"),
        '# Example\n\n```ts import.meta.vitest\nimport {add} from "./helper.js"\nadd(1,2) // => 99\n```',
      )

      const failed = yield* run()

      assert.strictEqual(failed.code, 1, failed.output)
      assert.include(failed.output, "guide.md")
      assert.include(failed.output, "line 3")
    }).pipe(Effect.provide(NodeServices.layer))
  },
  20000,
)
