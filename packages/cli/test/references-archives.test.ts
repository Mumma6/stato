import { fileURLToPath } from "node:url"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path } from "effect"
import { installArchiveConsumer } from "./ArchiveFixture.js"
import { freePort, readPage, readResponse, runProcess, withServer } from "./ConsumerProcess.js"
import {
  configuredSite,
  contractsSource,
  installReferences,
  selectionSource,
  writeSchemaGuide,
} from "./ReferenceConsumer.js"

it.live(
  "adds existing Effect definitions to an independent Markdown site without optional tools or running services",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "stato-reference-consumer-",
      })
      const root = yield* installArchiveConsumer(temporary, true)

      // First it remains an ordinary Markdown site; an available adapter is not an installed one.
      yield* runProcess(root, "pnpm", ["build"])
      const installation = yield* installReferences(root)

      assert.notInclude(installation, "unmet peer")
      yield* writeSchemaGuide(root)
      yield* runProcess(root, "pnpm", ["typecheck"])
      yield* runProcess(root, "pnpm", ["build"])
      const first = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/person/index.html"),
      )

      assert.include(first, "display name")
      assert.notInclude(first, "data-stato-explorer")
      const installed = yield* fileSystem.readDirectory(path.join(root, "node_modules/.pnpm"))

      assert.isFalse(
        Array.some(installed, (name) => {
          return (
            name.includes("@effect+docgen") ||
            name.includes("@effect+doctest") ||
            name.startsWith("vitest@")
          )
        }),
      )

      const port = yield* freePort
      const rootUrl = `http://localhost:${port}/`

      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          Effect.gen(function* () {
            yield* readPage(rootUrl, 'href="/reference/person/"')
            yield* readPage(`${rootUrl}reference/person/`, "display name")
          }),
        ),
      )
      yield* Effect.scoped(
        withServer(
          root,
          "dev",
          port,
          Effect.gen(function* () {
            yield* readPage(`${rootUrl}reference/person/`, "nickname")
            const schema = path.join(root, "definitions/person.ts")
            const original = yield* fileSystem.readFileString(schema)

            yield* fileSystem.writeFileString(schema, original.replace("nickname:", "alias:"))
            yield* readPage(`${rootUrl}reference/person/`, "alias", "new ErrorOverlay")
            yield* fileSystem.writeFileString(schema, original)
            yield* readPage(`${rootUrl}reference/person/`, "nickname", "new ErrorOverlay")
          }),
        ),
      )

      yield* fileSystem.writeFileString(
        path.join(root, "definitions/contracts.ts"),
        contractsSource,
      )
      yield* fileSystem.writeFileString(path.join(root, "references.ts"), selectionSource())
      yield* fileSystem.writeFileString(path.join(root, "stato.config.ts"), configuredSite)
      yield* fileSystem.writeFileString(
        path.join(root, "content/index.md"),
        "---\ntitle: People guide\n---\n## Create a person\n\n[Person](@ref/schema:Person)\n[API](@ref/http-api:People)\n[RPC](@ref/rpc:People)\n",
      )
      yield* runProcess(root, "pnpm", ["typecheck"])
      const url = `http://localhost:${port}/manual/`

      yield* Effect.scoped(
        withServer(
          root,
          "dev",
          port,
          Effect.gen(function* () {
            yield* readPage(url, 'href="/manual/reference/person/"', "new ErrorOverlay")
            yield* readPage(`${url}reference/people-api/`, "GET")
            yield* readPage(`${url}reference/people-rpc/`, "FindPerson")
            const schema = path.join(root, "definitions/person.ts")
            const original = yield* fileSystem.readFileString(schema)

            yield* fileSystem.writeFileString(
              schema,
              original.replace("nickname:", "displayAlias:"),
            )
            yield* readPage(`${url}reference/person/`, "displayAlias", "new ErrorOverlay")
            yield* readPage(`${url}reference/people-rpc/`, "displayAlias", "new ErrorOverlay")
            yield* fileSystem.writeFileString(
              path.join(root, "references.ts"),
              selectionSource("/reference/profile/"),
            )
            const moved = yield* readPage(
              url,
              'href="/manual/reference/profile/"',
              "new ErrorOverlay",
            )

            assert.notInclude(moved, 'href="/manual/reference/person/"')
            const removed = yield* readResponse(`${url}reference/person/`)

            assert.strictEqual(removed.status, 404)
            yield* readPage(`${url}reference/profile/`, "displayAlias")
          }),
        ),
      )
      yield* runProcess(root, "pnpm", ["build"])
      const home = yield* fileSystem.readFileString(path.join(root, "dist/index.html"))
      const search = yield* fileSystem.readFileString(path.join(root, "dist/search/index.html"))
      const reference = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/profile/index.html"),
      )

      assert.include(home, 'href="/manual/reference/profile/"')
      assert.include(search, "People RPC")
      assert.notInclude(search, "displayAlias")
      const searchAssets = path.join(root, "dist/_stato-search")
      const searchFiles = yield* fileSystem.readDirectory(searchAssets, { recursive: true })
      const searchShards = yield* Effect.forEach(
        searchFiles.filter((file) => {
          return /shard-[0-9]+\.json$/u.test(file)
        }),
        (file) => {
          return fileSystem.readFileString(path.join(searchAssets, file))
        },
      )
      assert.isTrue(
        searchShards.some((shard) => {
          return shard.includes("displayAlias")
        }),
      )
      assert.include(reference, "Linked from")
      assert.include(reference, "People guide")
      assert.notInclude(reference, "<script")
      assert.isFalse(yield* fileSystem.exists(path.join(root, "dist/reference/person/index.html")))
      const openApi = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/people-api/openapi.json"),
      )
      const openRpc = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/people-rpc/openrpc.json"),
      )

      assert.include(openApi, "/people")
      assert.include(openRpc, "FindPerson")
      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          Effect.gen(function* () {
            yield* readPage(`${url}reference/profile/`, "displayAlias")
            yield* readPage(`${url}reference/people-api/openapi.json`, "/people")
            yield* readPage(`${url}reference/people-rpc/openrpc.json`, "FindPerson")
          }),
        ),
      )
    }).pipe(Effect.provide(NodeServices.layer))
  },
  { timeout: 120000 },
)

it.live(
  "upgrades an existing Markdown-only bundle project using one copied adapter archive",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "stato-add-references-",
      })
      const root = yield* installArchiveConsumer(temporary)
      const bundle = path.join(temporary, "reference-bundle")
      const repository = fileURLToPath(new URL("../../../", import.meta.url))

      yield* runProcess(repository, process.execPath, [
        path.join(repository, "packages/cli/dist/PackageLocalMain.js"),
        bundle,
        "--references",
      ])
      const installation = yield* installReferences(root, bundle)

      assert.notInclude(installation, "unmet peer")
      yield* fileSystem.remove(bundle, { recursive: true })
      yield* writeSchemaGuide(root)
      yield* runProcess(root, "pnpm", ["typecheck"])
      yield* runProcess(root, "pnpm", ["build"])
      const html = yield* fileSystem.readFileString(
        path.join(root, "dist/reference/person/index.html"),
      )

      assert.include(html, "display name")
      assert.notInclude(html, "data-stato-explorer")
    }).pipe(Effect.provide(NodeServices.layer))
  },
  { timeout: 120000 },
)
