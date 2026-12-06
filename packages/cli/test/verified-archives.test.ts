import { fileURLToPath } from "node:url"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Schema } from "effect"
import { installArchiveConsumer } from "./ArchiveFixture.js"
import { runProcess } from "./ConsumerProcess.js"
import { installReferences } from "./ReferenceConsumer.js"

const JsonRecord = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

const greeting = `/** Format a greeting from the reader's name. */
export const greet = (name: string): string => {
  return \`Hello, \${name}!\`
}
`

const examplePage = (expression: string) => {
  return `---
title: Use the greeting
guideKey: greeting-example
---

[Greeting API](/reference/greeting/)

\`\`\`ts import.meta.vitest name="greet by name"
import { greet } from "../src/greeting.js"
${expression}
\`\`\`
`
}

it.live(
  "runs TypeScript reference extraction and example verification from installed archives",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "stato-verified-archives-",
      })
      const root = yield* installArchiveConsumer(temporary, true)

      yield* installReferences(root)

      const guides = new URL("../../../apps/docs/content/guides/", import.meta.url)
      const [guide, referenceGuide] = yield* Effect.all([
        fileSystem.readFileString(fileURLToPath(new URL("verified-examples.md", guides))),
        fileSystem.readFileString(fileURLToPath(new URL("typescript-references.md", guides))),
      ])
      const installArguments = yield* Schema.decodeUnknownEffect(
        Schema.NonEmptyArray(Schema.NonEmptyString),
      )(
        Array.map(
          Array.fromIterable(
            [guide, referenceGuide].join("\n").matchAll(/^npm install -D (.+)$/gm),
          ),
          (command) => {
            return command[1]
          },
        ),
      )
      const modules = yield* fileSystem.readFileString(
        path.join(root, "node_modules/.modules.yaml"),
      )
      const store = yield* Schema.decodeUnknownEffect(Schema.NonEmptyString)(
        modules.match(/^storeDir: (.+)$/m)?.[1],
      )
      const packages = Array.dedupe(
        Array.flatMap(installArguments, (line) => {
          return line.split(" ")
        }),
      )
      // Match the workspace lockfile for the parser's floating formatter dependency.
      yield* runProcess(root, "pnpm", ["pkg", "set", "pnpm.overrides.prettier=3.10.1"])
      const installation = yield* runProcess(root, "pnpm", [
        "add",
        "-D",
        ...packages,
        "--prefer-offline",
        "--store-dir",
        store,
        "--ignore-scripts",
      ])

      assert.notInclude(installation, "unmet peer")
      const vitestConfig = yield* Schema.decodeUnknownEffect(Schema.NonEmptyString)(
        guide.match(
          /^```ts\n(import \{ plugin \} from "@effect\/doctest\/Plugin"[\s\S]*?)^```/m,
        )?.[1],
      )

      yield* fileSystem.makeDirectory(path.join(root, "src"))
      yield* fileSystem.writeFileString(path.join(root, "src/greeting.ts"), greeting)
      yield* fileSystem.writeFileString(path.join(root, "vitest.config.ts"), vitestConfig)
      const config = yield* fileSystem
        .readFileString(path.join(root, "tsconfig.json"))
        .pipe(Effect.flatMap(Schema.decodeUnknownEffect(JsonRecord)))

      yield* fileSystem.writeFileString(
        path.join(root, "tsconfig.json"),
        JSON.stringify({
          ...config,
          include: ["stato.config.ts", "vitest.config.ts", "src/**/*.ts"],
        }),
      )
      yield* fileSystem.writeFileString(
        path.join(root, "stato.config.ts"),
        `import type { StatoConfig } from "@stato/core"

export default {
  site: { title: "Greeting docs" },
  declarationCatalog: { package: "@example/greetings" },
  typescriptReferences: [{ source: "src/greeting.ts", title: "Greeting API", route: "/reference/greeting/" }],
  verification: {
    sources: ["content/examples.md"],
    tsconfig: "tsconfig.json",
    vitestConfig: "vitest.config.ts",
  },
} satisfies StatoConfig
`,
      )
      const content = path.join(root, "content/examples.md")
      const passing = examplePage('greet("Stato") // => "Hello, Stato!"')

      yield* fileSystem.writeFileString(content, passing)
      yield* runProcess(root, "pnpm", ["typecheck"])
      yield* runProcess(root, "pnpm", ["exec", "vitest", "run"])
      yield* runProcess(root, "pnpm", ["build"])

      const reference = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/greeting/index.html"),
      )

      assert.include(reference, "Format a greeting from the reader")
      assert.include(reference, "Greeting API")
      const evidence = yield* fileSystem
        .readFileString(path.join(root, "dist/stato-declarations.json"))
        .pipe(Effect.flatMap(Schema.decodeUnknownEffect(JsonRecord)))
      expect(evidence.records).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: expect.objectContaining({ name: "greeting-example" }),
            facts: expect.arrayContaining([
              expect.objectContaining({
                kind: "program-example-check",
                source: "content/examples.md",
                mode: "both",
                outcome: "passed",
                sha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
              }),
            ]),
          }),
        ]),
      )
      const report = yield* fileSystem
        .readFileString(path.join(root, "dist/stato-examples.json"))
        .pipe(Effect.flatMap(Schema.decodeUnknownEffect(JsonRecord)))
      expect(report).toEqual({
        version: 1,
        examples: [
          {
            source: "content/examples.md",
            fenceLine: 8,
            snippetLine: 1,
            mode: "both",
            outcome: "passed",
          },
        ],
      })

      yield* fileSystem.writeFileString(content, examplePage("greet(42)"))
      const typeFailure = yield* runProcess(root, "pnpm", ["build"], 1)

      assert.include(typeFailure, "content/examples.md")
      assert.include(typeFailure, "TS2345")
      yield* fileSystem.writeFileString(
        content,
        examplePage('greet("Stato") // => "Incorrect greeting"'),
      )
      const runtimeFailure = yield* runProcess(root, "pnpm", ["build"], 1)

      assert.include(runtimeFailure, "Selected runtime examples failed")
      assert.include(runtimeFailure, "greet by name")

      yield* fileSystem.writeFileString(content, passing)
      yield* runProcess(root, "pnpm", ["build"])
    }).pipe(Effect.provide(NodeServices.layer))
  },
  { timeout: 120000 },
)
