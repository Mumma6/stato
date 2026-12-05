import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Layer, Path } from "effect"
import { ProjectInitializer } from "../src/ProjectInitializer.js"
import { SiteRunner } from "../src/SiteRunner.js"
import { freePort, readPage, runProcess } from "./ConsumerProcess.js"

const application = Layer.merge(ProjectInitializer.layer, SiteRunner.layer).pipe(
  Layer.provideMerge(NodeServices.layer),
)

it.live(
  "installs, typechecks and builds a standalone linked consumer without Vite configuration",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-consumer-" })
      const root = path.join(temporary, "docs")
      const initializer = yield* ProjectInitializer

      yield* initializer.create(root)
      yield* runProcess(root, "pnpm", [
        "install",
        "--prefer-offline",
        "--ignore-workspace",
        "--ignore-scripts",
      ])
      yield* runProcess(root, "pnpm", ["typecheck"])
      yield* fileSystem.writeFileString(
        path.join(root, "vite.config.ts"),
        'throw new Error("The CLI must not evaluate a separate Vite config")',
      )
      yield* runProcess(root, "pnpm", ["build"])

      const html = yield* fileSystem.readFileString(path.join(root, "dist/index.html"))
      assert.include(html, "Your documentation starts here.")
      assert.include(html, 'href="/guide/"')
      assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/guide/index.html")))
      assert.isTrue(yield* fileSystem.exists(path.join(root, "dist/stato.css")))

      // The local CLI resolves the project root even when launched from another directory.
      const entry = fileURLToPath(new URL("../bin/stato.js", import.meta.url))
      yield* fileSystem.writeFileString(
        path.join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\n[Broken](/missing/)\n",
      )
      const output = yield* runProcess(
        temporary,
        process.execPath,
        [entry, "build", "--root", root],
        1,
      )

      assert.include(output, "/missing/")
      assert.include(output, "guide.md")
      assert.notInclude(output, "~effect/Effect")
      assert.notInclude(output, "at file://")
      const existing = yield* runProcess(temporary, process.execPath, [entry, "init", root], 1)

      assert.include(existing, "already exists")
      assert.notInclude(existing, "~effect/Effect")
      assert.notInclude(existing, "at file://")
    }).pipe(Effect.provide(application))
  },
  { timeout: 60000 },
)

it.live(
  "reloads content and closes dev and preview servers when their scopes end",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-servers-" })
      const root = path.join(temporary, "docs")
      const initializer = yield* ProjectInitializer
      const runner = yield* SiteRunner

      yield* initializer.create(root)
      const port = yield* freePort
      const url = `http://localhost:${port}/`

      yield* Effect.scoped(
        Effect.gen(function* () {
          const fiber = yield* runner.develop({ root, port }).pipe(Effect.forkScoped)
          yield* readPage(url, "Make it yours")
          yield* fileSystem.writeFileString(
            path.join(root, "content/index.md"),
            "---\ntitle: Updated\n---\nUpdated locally\n",
          )
          yield* readPage(url, "Updated locally")
          yield* fileSystem.writeFileString(
            path.join(root, "content/index.md"),
            "---\ndescription: Missing title\n---\nBroken frontmatter\n",
          )
          yield* readPage(url, "index.md:")
          yield* fileSystem.writeFileString(
            path.join(root, "content/index.md"),
            "---\ntitle: Updated\n---\nUpdated locally\n",
          )
          yield* readPage(url, "Updated locally")
          yield* fileSystem.writeFileString(
            path.join(root, "content/next.md"),
            "---\ntitle: Next page\n---\nNew page content\n",
          )
          yield* readPage(`${url}next/`, "New page content")
          yield* Fiber.interrupt(fiber)
        }),
      )

      yield* runner.build(root)
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* runner.preview({ root, port }).pipe(Effect.forkScoped)
          yield* readPage(url, "Updated locally")
          yield* readPage(`${url}next/`, "New page content")
        }),
      )

      // Reusing the same port proves both scoped server finalizers released their sockets.
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* runner.preview({ root, port }).pipe(Effect.forkScoped)
          yield* readPage(url, "Updated locally")
        }),
      )
    }).pipe(Effect.provide(application))
  },
  { timeout: 60000 },
)
