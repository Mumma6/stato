import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect, Option, Schema } from "effect"
import { createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { verifySchemaExample } from "../src/SchemaExample.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const fence = (source = "snippets/greeting.ts", value = "") => {
  return `\`\`\`ts source="${source}"\n${value}\n\`\`\``
}

const setup = Effect.fn("test.codeSourceFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-code-sources-")

  yield* fileSystem.makeDirectory(join(root, "content"))
  yield* fileSystem.makeDirectory(join(root, "snippets"))
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    'export default {site:{title:"Sources"},search:false,enhanceContent:false}',
  )
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    `---\ntitle: Examples\n---\n## Actual source\n\n${fence()}`,
  )

  return { root, fileSystem }
})

it.effect(
  "renders real source without importing it, including nested native Markdown containers",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const source = 'throw new Error("Never execute <script> during documentation");\n'

      yield* fileSystem.writeFileString(join(root, "snippets/greeting.ts"), source)
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        `---\ntitle: Examples\n---\n## Actual source\n\n${fence()}\n\n> ${fence().split("\n").join("\n> ")}\n\n::::Tabs{label="Examples"}\n:::Tab{title="Source"}\n${fence()}\n:::\n:::Tab{title="Ordinary"}\n\`\`\`ts title="Unchanged"\nconst ordinary = 1\n\`\`\`\n:::\n::::`,
      )
      const snapshot = yield* compileSite(root)
      const window = yield* windowFor(snapshot.assets[0]?.html ?? "")
      const blocks = Array.fromIterable(window.document.querySelectorAll("pre code"))

      expect(blocks).toHaveLength(4)
      expect(blocks[0]?.textContent).toBe(source)
      expect(blocks[1]?.textContent).toBe(source)
      expect(blocks[2]?.textContent).toBe(source)
      expect(blocks[3]?.textContent).toContain("const ordinary = 1")
      expect(window.document.querySelectorAll("script")).toHaveLength(0)
      expect(window.document.querySelector("pre span")?.getAttribute("style")).toContain(
        "--stato-code-",
      )
      expect(snapshot.index.documents[0]?.text).toContain(source)
      expect(snapshot.dependencies).toContain(join(root, "snippets/greeting.ts"))
      expect(window.document.getElementById("actual-source")).not.toBeNull()
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect("reports source metadata, missing files, boundaries and publication failures", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* setup()
    yield* fileSystem.writeFileString(join(root, "snippets/greeting.ts"), "const value = 1")
    const outside = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-code-outside-" })

    yield* fileSystem.writeFileString(join(outside, "outside.ts"), "const outside = true")
    yield* fileSystem.symlink(join(outside, "outside.ts"), join(root, "snippets/link.ts"))
    yield* fileSystem.writeFileString(join(root, "snippets/large.ts"), "a".repeat(256 * 1024 + 1))
    yield* Effect.forEach(
      [
        [fence("../outside.ts"), "must stay inside"],
        [fence(join(root, "snippets/greeting.ts")), "must stay inside"],
        [fence("snippets/link.ts"), "resolves outside"],
        [fence("snippets/large.ts"), "256 KiB"],
        [fence("snippets"), "regular text file"],
        [fence("snippets/missing.ts"), "Cannot resolve code source"],
        [fence("snippets/greeting.ts", "const duplicated = 1"), "empty fence body"],
        ['```ts source="snippets/greeting.ts" extra="unsupported"\n```', "requires exactly"],
      ] as const,
      Effect.fnUntraced(function* ([markdown, detail]) {
        yield* fileSystem.writeFileString(
          join(root, "content/index.md"),
          `---\ntitle: Example\n---\n${markdown}`,
        )
        const failure = yield* Effect.flip(compileSite(root))

        expect(failure.message).toContain("index.md")
        expect(failure.message).toContain(detail)
      }),
    )
    yield* fileSystem.writeFileString(join(root, "content/index.md"), "---\ntitle: Home\n---\nHome")
    yield* fileSystem.writeFileString(
      join(root, "content/draft.md"),
      `---\ntitle: Draft\ndraft: true\n---\n${fence("snippets/missing.ts")}`,
    )
    const production = yield* compileSite(root)

    expect(production.index.documents).toHaveLength(1)
    expect(
      Option.isNone(
        Array.findFirst(production.dependencies, (file) => {
          return file.endsWith("missing.ts")
        }),
      ),
    ).toBe(true)
    const development = yield* Effect.flip(compileSite(root, {}, true))

    expect(development.message).toContain("draft.md")
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "only checks JSON sources with an explicit published Schema selection at build time",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const page = join(root, "content/index.md")
      const json = "snippets/request.json"
      const reference = "@ref/schema:Request"

      yield* fileSystem.writeFileString(join(root, json), "{ invalid }")
      yield* fileSystem.writeFileString(
        page,
        ["---", "title: Examples", "---", "", '```json source="snippets/request.json"', "```"].join(
          "\n",
        ),
      )
      yield* compileSite(root)

      yield* fileSystem.writeFileString(
        page,
        [
          "---",
          "title: Examples",
          "---",
          "",
          '```json source="snippets/request.json" verify="@ref/schema:Request"',
          "```",
        ].join("\n"),
      )
      yield* compileSite(root, {}, true)
      const failure = yield* compileSite(root).pipe(Effect.flip)

      expect(failure).toMatchObject({
        diagnostics: [
          {
            source: "content/index.md",
            exampleFile: json,
            reference,
            code: "stato.example-schema-reference",
            issues: [],
          },
        ],
      })
      expect(failure.message).toContain(json)
      expect(failure.message).toContain(reference)
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect("keeps all Schema issue paths and preserves array indices as numbers", () => {
  return Effect.gen(function* () {
    const schema = Schema.Struct({
      readers: Schema.Array(Schema.Struct({ name: Schema.String })),
      active: Schema.Boolean,
    })
    const failure = yield* verifySchemaExample(
      "content/readers.md",
      "requests/readers.json",
      "@ref/schema:Readers",
      '{"readers":[{"name":1},{"name":2}],"active":"yes"}',
      Option.some(schema),
    ).pipe(Effect.flip)

    expect(failure.code).toBe("stato.example-schema")
    expect(
      Array.map(failure.issues, (issue) => {
        return issue.path
      }),
    ).toEqual([["readers", 0, "name"], ["readers", 1, "name"], ["active"]])
  })
})

it.live(
  "recovers after a missing source is created and reloads a symlink target",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const sourceDirectory = join(root, "implementation")
      const target = join(sourceDirectory, "actual.ts")

      yield* fileSystem.makeDirectory(sourceDirectory)
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            server: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          })
        },
      )
      yield* Effect.tryPromise(() => {
        return server.listen()
      })
      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const read = Effect.fn("test.readCodeSource")(function* () {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      const waitFor = (text: string) => {
        return Effect.tryPromise(() => {
          return expect
            .poll(
              () => {
                return Effect.runPromise(read())
              },
              { timeout: 10000 },
            )
            .toContain(text)
        })
      }
      expect(yield* read()).toContain("Cannot resolve code source")
      yield* fileSystem.writeFileString(target, '// Original source\nconst example = "original"')
      yield* fileSystem.symlink(target, join(root, "snippets/greeting.ts"))
      yield* waitFor("Original source")
      yield* fileSystem.writeFileString(target, '// Updated source\nconst example = "updated"')
      yield* waitFor("Updated source")
      yield* fileSystem.remove(target)
      yield* waitFor("Cannot resolve code source")
      yield* fileSystem.writeFileString(target, "// Recovered source")
      yield* waitFor("Recovered source")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
