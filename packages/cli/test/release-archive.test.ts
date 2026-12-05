import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Array, Config, Effect, FileSystem, Option, Path, Schema } from "effect"
import { packageRelease } from "../src/PackageRelease.js"
import { freePort, readPage, runProcess, withServer } from "./ConsumerProcess.js"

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

      yield* runProcess(bootstrap, process.execPath, [launcher, "init", root])
      const starter = yield* fileSystem
        .readFileString(path.join(root, "package.json"))
        .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Starter)))

      assert.strictEqual(starter.devDependencies["stato-docs"], manifest.version)
      assert.notInclude(JSON.stringify(starter.devDependencies), "link:")
      assert.notInclude(JSON.stringify(starter.devDependencies), "file:")

      yield* install(root)
      assert.isFalse(yield* fileSystem.exists(path.join(root, "node_modules/@effect/docgen")))
      assert.isFalse(yield* fileSystem.exists(path.join(root, "node_modules/@effect/doctest")))

      yield* runProcess(root, "npm", ["run", "typecheck"])
      yield* runProcess(root, "npm", ["run", "build"])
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
          }),
          launcher,
        ),
      )

      yield* fileSystem.writeFileString(
        path.join(root, "references.ts"),
        `import type { References } from "stato-docs/references"
import { Schema } from "effect"
export const User = Schema.Struct({ nickname: Schema.String })
export default { schemas: [{name:"User",title:"User",route:"/reference/user/",schema:User}] } satisfies References
`,
      )
      yield* fileSystem.writeFileString(
        path.join(root, "explorers.ts"),
        `import { schemaExplorer } from "stato-docs/explorer"
import { User } from "./references.js"
export default { "schema:User": schemaExplorer(User) }
`,
      )
      const currentHome = yield* fileSystem.readFileString(path.join(root, "content/index.md"))

      yield* fileSystem.writeFileString(
        path.join(root, "content/index.md"),
        `${currentHome}\n::Schema{ref="schema:User" explore="true"}\n`,
      )
      yield* fileSystem.writeFileString(
        path.join(root, "stato.config.ts"),
        `import type { StatoConfig } from "stato-docs"
export default {site:{title:"Released docs"},references:"references.ts",schemaExplorer:"explorers.ts",base:"/manual/"} satisfies StatoConfig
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
      assert.include(
        yield* fileSystem.readFileString(path.join(root, "dist/index.html")),
        "data-stato-explorer",
      )

      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          readPage(`${address}manual/reference/user/`, "nickname").pipe(Effect.asVoid),
          launcher,
        ),
      )
    }).pipe(Effect.provide(NodeServices.layer))
  },
  { timeout: 120000 },
)
