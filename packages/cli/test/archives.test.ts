import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Effect, FileSystem, Path } from "effect"
import { installArchiveConsumer } from "./ArchiveFixture.js"
import { authoringJourney, prepareAuthoring, verifyAuthoredBuild } from "./AuthoringJourney.js"
import { freePort, readPage, runProcess, withServer } from "./ConsumerProcess.js"

it.live(
  "builds, reloads and previews Markdown using only installed archives without optional tools",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-archives-" })
      const root = yield* installArchiveConsumer(temporary)
      const port = yield* freePort
      const url = `http://localhost:${port}/manual/`

      const resolved = yield* runProcess(root, process.execPath, [
        "--input-type=module",
        "--eval",
        'console.log(import.meta.resolve("@stato/core"));console.log(import.meta.resolve("@stato/cli"))',
      ])

      assert.include(resolved, "/node_modules/")
      assert.include(resolved, temporary)
      assert.notInclude(resolved, "/packages/core/")
      assert.notInclude(resolved, "/packages/cli/")
      yield* runProcess(root, "pnpm", ["typecheck"])
      yield* runProcess(root, "pnpm", ["build"])

      const html = yield* fileSystem.readFileString(path.join(root, "dist/index.html"))
      const css = yield* fileSystem.readFileString(path.join(root, "dist/stato.css"))

      assert.include(html, "Your documentation starts here.")
      assert.include(html, 'href="/guide/"')
      const guide = yield* fileSystem.readFileString(path.join(root, "dist/guide/index.html"))
      const search = yield* fileSystem.readFileString(path.join(root, "dist/search/index.html"))

      assert.include(guide, "/assets/")
      assert.include(search, "/assets/")
      assert.include(css, "--stato-")
      assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/404.html")))
      assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/search/index.html")))

      const rootUrl = `http://localhost:${port}/`

      yield* Effect.scoped(
        withServer(
          root,
          "dev",
          port,
          Effect.gen(function* () {
            yield* readPage(rootUrl, "Your documentation starts here.")
            const page = path.join(root, "content/index.md")
            const original = yield* fileSystem.readFileString(page)

            yield* fileSystem.writeFileString(
              page,
              original.replace("Make it yours", "Start your manual"),
            )
            yield* readPage(rootUrl, "Start your manual", "new ErrorOverlay")
          }),
        ),
      )
      yield* runProcess(root, "pnpm", ["build"])
      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          Effect.gen(function* () {
            yield* readPage(rootUrl, "Start your manual")
            yield* readPage(`${rootUrl}guide/`, "Writing pages")
          }),
        ),
      )

      yield* prepareAuthoring(root)
      yield* Effect.scoped(withServer(root, "dev", port, authoringJourney(root, url)))
      yield* runProcess(root, "pnpm", ["build"])
      yield* verifyAuthoredBuild(root)
      yield* Effect.scoped(
        withServer(
          root,
          "preview",
          port,
          Effect.gen(function* () {
            yield* readPage(url, "Small manual")
            yield* readPage(`${url}guide/start/`, "First steps")
            yield* readPage(`${url}downloads/example.txt`, "Restored example download")
          }),
        ),
      )

      // Absent optional adapters must fail only when explicitly selected.
      yield* fileSystem.writeFileString(
        path.join(root, "stato.config.ts"),
        'export default {site:{title:"Archive site"},references:"references.ts"}',
      )
      const diagnostic = yield* runProcess(root, "pnpm", ["build"], 1)

      assert.include(diagnostic, "Install a compatible @stato/docgen")
      assert.include(diagnostic, "references.ts")
      assert.notInclude(diagnostic, "~effect/Effect")
    }).pipe(Effect.provide(NodeServices.layer))
  },
  { timeout: 120000 },
)
