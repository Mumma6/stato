import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Array, Config, Effect, FileSystem, Option, Path, Schema } from "effect"
import { packageRelease } from "../src/PackageRelease.js"
import { freePort, readPage, runProcess, withServer } from "./ConsumerProcess.js"

import { checkMixedEffectConsumer } from "./MixedEffectConsumer.js"
import { checkReleaseBrowser } from "./ReleaseBrowser.js"

const Published = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.Literal("stato-docs"),
    version: Schema.String,
    bin: Schema.Struct({ stato: Schema.Literal("./bin/stato.js") }),
  }),
)
const Starter = Schema.fromJsonString(
  Schema.Struct({ devDependencies: Schema.Record(Schema.String, Schema.String) }),
)
const launcher = "./node_modules/stato-docs/bin/stato.js"
const fixtureSource =
  "https://github.com/Mumma6/stato/blob/6b92a63dd21595df3c498a85a0d48c198996ef63/packages/cli/test/release-archive.test.ts"
const referenceSources = {
  definition: { label: "User schema", url: `${fixtureSource}#L170` },
  selection: { label: "User selection", url: `${fixtureSource}#L171` },
}

it.live(
  "installs the exact registry archive and builds a typed starter with optional Effect references",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const scratch = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-registry-test-" })
      const supplied = yield* Config.option(Config.NonEmptyString("STATO_RELEASE_ARCHIVE"))
      const archive = Option.isSome(supplied)
        ? path.resolve(supplied.value)
        : yield* packageRelease(path.join(scratch, "release"), "0.1.0")
      const manifest = yield* runProcess(scratch, "tar", [
        "-xOf",
        archive,
        "package/package.json",
      ]).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Published)))
      const install = (directory: string) => {
        return runProcess(directory, "npm", [
          "install",
          "--save-dev",
          "--prefer-offline",
          "--ignore-scripts",
          "--no-audit",
          "--registry=https://registry.npmjs.org/",
          "--cache",
          path.join(scratch, "npm-cache"),
          archive,
        ])
      }

      const bootstrap = path.join(scratch, "bootstrap")
      const root = path.join(scratch, "independent docs")

      yield* fileSystem.makeDirectory(bootstrap)
      yield* fileSystem.writeFileString(path.join(bootstrap, "package.json"), '{"private":true}')
      yield* install(bootstrap)
      const installedVersion = yield* runProcess(bootstrap, process.execPath, [
        launcher,
        "--version",
      ])

      assert.strictEqual(installedVersion.trim(), `stato v${manifest.version}`)

      const instructions = yield* runProcess(bootstrap, process.execPath, [launcher, "init", root])
      assert.include(instructions, "npm install\n  npm run dev")
      const starterReadme = yield* fileSystem.readFileString(path.join(root, "README.md"))
      assert.include(starterReadme, "npm install\nnpm run dev")
      assert.include(starterReadme, "pnpm install")
      const starter = yield* fileSystem
        .readFileString(path.join(root, "package.json"))
        .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Starter)))

      assert.strictEqual(starter.devDependencies["stato-docs"], manifest.version)
      assert.notInclude(JSON.stringify(starter.devDependencies), "link:")
      assert.notInclude(JSON.stringify(starter.devDependencies), "file:")

      yield* install(root)
      assert.isFalse(yield* fileSystem.exists(path.join(root, "node_modules/@effect/docgen")))
      assert.isFalse(yield* fileSystem.exists(path.join(root, "node_modules/@effect/doctest")))

      yield* fileSystem.writeFileString(path.join(root, "copy-example.sh"), 'echo "<ready> & done"')
      yield* fileSystem.writeFileString(
        path.join(root, "content/copy.md"),
        [
          "---",
          "title: Copy a command",
          "---",
          "",
          '```sh source="copy-example.sh"',
          "```",
          "",
        ].join("\n"),
      )
      const homeFile = path.join(root, "content/index.md")
      const originalHome = yield* fileSystem.readFileString(homeFile)
      const writingGuide = yield* fileSystem.readFileString(path.join(root, "content/guide.md"))
      const example = writingGuide.match(/```markdown\n([\s\S]+?)\n```/)?.[1]
      assert.isString(example, "The writing guide should include a complete page to copy")
      yield* fileSystem.writeFileString(path.join(root, "content/next.md"), `${example}\n`)
      yield* fileSystem.writeFileString(
        homeFile,
        `${originalHome}\n## UniqueHeadingToken\n\n## UniqueHeadingToken\n\nLäsarens guide · 日本語\n\n[Second occurrence](#uniqueheadingtoken-2)\n`,
      )

      yield* runProcess(root, "npm", ["run", "typecheck"])
      yield* runProcess(root, "npm", ["run", "build"])
      const next = yield* fileSystem.readFileString(path.join(root, "dist/next/index.md"))
      assert.include(next, "# My next page")
      assert.include(
        yield* fileSystem.readFileString(path.join(root, "dist/index.html")),
        "Your documentation starts here.",
      )
      const assets = path.join(root, "dist/assets")
      const client = Array.findFirst(yield* fileSystem.readDirectory(assets), (file) => {
        return file.startsWith("_stato-search-client-") && file.endsWith(".js")
      })

      assert.isTrue(Option.isSome(client), "Search should emit a client entry")

      if (Option.isSome(client)) {
        const script = yield* fileSystem.readFileString(path.join(assets, client.value))

        assert.isAbove(script.trim().length, 0, "The search entry must launch the browser app")
      }

      const port = yield* freePort
      const address = `http://localhost:${port}/`

      if (Option.isSome(supplied)) {
        yield* Effect.scoped(
          withServer(
            root,
            "preview",
            port,
            readPage(address, "Your documentation starts here.").pipe(
              Effect.andThen(checkReleaseBrowser(address)),
            ),
            launcher,
          ),
        )
      }

      yield* Effect.scoped(
        withServer(
          root,
          "dev",
          port,
          Effect.gen(function* () {
            yield* readPage(address, "Your documentation starts here.")

            const home = path.join(root, "content/index.md")
            const old = yield* fileSystem.readFileString(home)

            yield* fileSystem.writeFileString(
              home,
              old.replace("Make it yours", "Released Markdown"),
            )
            yield* readPage(address, "Released Markdown")
            yield* readPage(`${address}index.md`, "Released Markdown")
          }),
          launcher,
        ),
      )

      yield* fileSystem.writeFileString(
        path.join(root, "references.ts"),
        `import type { References } from "stato-docs/references"
import { Schema } from "effect"
export const User = Schema.Struct({ nickname: Schema.String, tags: Schema.Array(Schema.String.check(Schema.isMinLength(7))) })
export default {
  schemas: [
    {name:"User",title:"User",route:"/reference/user/",schema:User,referenceSources:${JSON.stringify(referenceSources)}},
    {name:"Team",title:"Team",route:"/reference/team/",schema:Schema.Struct({members:Schema.Number})},
  ],
} satisfies References
`,
      )
      yield* fileSystem.writeFileString(
        path.join(root, "explorers.ts"),
        `import { schemaExplorer } from "stato-docs/explorer"
import { User } from "./references.js"
if ("document" in globalThis) { Reflect.set(globalThis, "statoSchemaFixtureLoaded", true) }
export default { "schema:User": schemaExplorer(User) }
`,
      )
      const currentHome = yield* fileSystem.readFileString(path.join(root, "content/index.md"))

      yield* fileSystem.writeFileString(
        path.join(root, "content/index.md"),
        `${currentHome}\n\n::Schema{ref="schema:User" explore="true"}\n`,
      )
      yield* fileSystem.writeFileString(
        path.join(root, "stato.config.ts"),
        `import type { StatoConfig } from "stato-docs"
export default {site:{title:"Released docs",footer:"Reader handbook"},aliases:{"/old-welcome/":"/"},references:"references.ts",schemaExplorer:"explorers.ts",base:"/manual/"} satisfies StatoConfig
`,
      )
      const tsconfig = path.join(root, "tsconfig.json")
      const currentTsconfig = yield* fileSystem.readFileString(tsconfig)

      yield* fileSystem.writeFileString(
        tsconfig,
        currentTsconfig.replace("stato.config.ts", "*.ts"),
      )
      yield* runProcess(root, "npm", ["run", "typecheck"])
      yield* runProcess(root, "npm", ["run", "build"])

      const reference = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/user/index.html"),
      )

      assert.include(reference, "nickname")
      assert.match(reference, /each item: [^<]*at least 7/)
      const homeHtml = yield* fileSystem.readFileString(path.join(root, "dist/index.html"))
      assert.lengthOf([...homeHtml.matchAll(/id="uniqueheadingtoken"/g)], 1)
      assert.lengthOf([...homeHtml.matchAll(/id="uniqueheadingtoken-2"/g)], 1)
      assert.include(homeHtml, "data-stato-explorer")
      assert.match(homeHtml, /each item: [^<]*at least 7/)

      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          Effect.gen(function* () {
            const base = `${address}manual/`
            const html = yield* readPage(`${base}reference/user/`, "nickname")
            const markdown = yield* readPage(
              `${base}reference/user/index.md`,
              "`nickname` · Required",
            )

            Array.forEach(
              [
                { role: "Definition", ...referenceSources.definition },
                { role: "Selected in", ...referenceSources.selection },
              ],
              ({ role, label, url }) => {
                assert.include(
                  html,
                  `<dt>${role}</dt><dd><a href="${url}"><code>${label}</code></a>`,
                )
                assert.include(markdown, `${role}: [${label}](${url})`)
              },
            )

            const team = yield* readPage(`${base}reference/team/`, "members")
            const teamMarkdown = yield* readPage(
              `${base}reference/team/index.md`,
              "`members` · Required",
            )
            assert.notInclude(team, "stato-reference-sources")
            assert.notInclude(teamMarkdown, "Definition:")
            assert.notInclude(teamMarkdown, "Selected in:")
            yield* readPage(`${base}llms.txt`, "/manual/reference/user/index.md")

            if (Option.isSome(supplied)) {
              yield* checkReleaseBrowser(base, "old-welcome/")
            }
          }),
          launcher,
        ),
      )

      const withdrawn = path.join(root, "content/copy.md")
      const commandPage = yield* fileSystem.readFileString(withdrawn)
      yield* fileSystem.writeFileString(
        withdrawn,
        commandPage.replace("title: Copy a command", "title: Copy a command\ndraft: true"),
      )
      yield* runProcess(root, "npm", ["run", "build"])
      assert.isFalse(yield* fileSystem.exists(path.join(root, "dist/copy/index.md")))
      assert.notInclude(
        yield* fileSystem.readFileString(path.join(root, "dist/llms.txt")),
        "/copy/index.md",
      )

      yield* fileSystem.writeFileString(
        homeFile,
        `${currentHome}\n[Missing occurrence](#uniqueheadingtoken-3)\n`,
      )
      const broken = yield* runProcess(root, "npm", ["run", "build"], 1)
      assert.include(broken, "index.md")
      assert.include(broken, "uniqueheadingtoken-3")

      yield* checkMixedEffectConsumer(archive, Option.isSome(supplied))
    }).pipe(Effect.provide(NodeServices.layer))
  },
  // This rehearsal installs into independent consumers before running the build and browser assertions.
  { timeout: 300000 },
)
