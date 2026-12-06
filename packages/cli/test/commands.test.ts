import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Console, Effect, FileSystem, Layer, Path, Ref } from "effect"
import { Command } from "effect/cli"
import { command } from "../src/commands.js"
import { migrationCommand } from "../src/MigrationCommand.js"
import { ProjectInitializer } from "../src/ProjectInitializer.js"
import { SiteRunner } from "../src/SiteRunner.js"

const testLayer = ProjectInitializer.layer.pipe(Layer.provideMerge(NodeServices.layer))

it.effect("creates linked Markdown projects and leaves existing files untouched", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-init-" })
    const target = path.join(temporary, "documentation with spaces")
    const missingParent = path.join(temporary, "missing", "documentation")
    const initializer = yield* ProjectInitializer

    const parentFailure = yield* initializer.create(missingParent).pipe(Effect.flip)
    assert.include(parentFailure.detail, "Parent directory does not exist")
    assert.isFalse(yield* fileSystem.exists(path.dirname(missingParent)))

    assert.strictEqual(yield* initializer.create(target), target)
    assert.isTrue(yield* fileSystem.exists(path.join(target, "content/index.md")))
    assert.isTrue(yield* fileSystem.exists(path.join(target, "public")))
    const readme = yield* fileSystem.readFileString(path.join(target, "README.md"))
    assert.include(readme, "pnpm typecheck")
    assert.include(readme, "pnpm build")
    assert.include(readme, "absolute links")
    assert.isFalse(yield* fileSystem.exists(path.join(target, "vite.config.ts")))
    assert.isFalse(yield* fileSystem.exists(path.join(target, "node_modules")))

    const manifest = yield* fileSystem.readFileString(path.join(target, "package.json"))
    assert.include(manifest, '"dev": "stato dev"')
    assert.include(manifest, '"@stato/cli": "link:')

    yield* fileSystem.writeFileString(path.join(target, "content/index.md"), "My existing page")
    const failure = yield* initializer.create(target).pipe(Effect.flip)

    assert.strictEqual(failure.source, target)
    assert.include(failure.detail, "already exists")
    assert.strictEqual(
      yield* fileSystem.readFileString(path.join(target, "content/index.md")),
      "My existing page",
    )

    const empty = path.join(temporary, "empty")
    yield* fileSystem.makeDirectory(empty)
    assert.include((yield* initializer.create(empty).pipe(Effect.flip)).detail, "already exists")
  }).pipe(Effect.provide(testLayer))
})

it.effect("parses native CLI commands and rejects invalid flags before running a service", () => {
  return Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<string>>([])
    const record = (value: string) => {
      return Ref.update(calls, (values) => {
        return [...values, value]
      })
    }
    const runner = Layer.succeed(
      SiteRunner,
      SiteRunner.of({
        build: (root) => {
          return record(`build:${root}`)
        },
        develop: ({ root, port }) => {
          return record(`dev:${root}:${port}`)
        },
        preview: ({ root, port }) => {
          return record(`preview:${root}:${port}`)
        },
      }),
    )
    const run = Command.runWith(command, { version: "0.0.0", renderErrors: false })
    const application = Layer.merge(runner, ProjectInitializer.layer).pipe(
      Layer.provideMerge(NodeServices.layer),
    )

    yield* run(["build", "--root", "some docs"]).pipe(Effect.provide(application))
    yield* run(["dev", "--root", "some docs", "--port", "5180"]).pipe(Effect.provide(application))
    yield* run(["preview"]).pipe(Effect.provide(application))

    const before = yield* Ref.get(calls)
    assert.deepEqual(before, ["build:some docs", "dev:some docs:5180", "preview:.:4173"])

    yield* run(["dev", "--port", "70000"]).pipe(Effect.provide(application), Effect.flip)
    yield* run(["dev", "--host", "0.0.0.0"]).pipe(Effect.provide(application), Effect.flip)
    yield* run(["unknown"]).pipe(Effect.provide(application), Effect.flip)
    assert.deepEqual(yield* Ref.get(calls), before)
  })
})

it.effect("inventories read-only Starlight source and preserves the Fumadocs invocation", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const starlight = fileURLToPath(new URL("fixtures/starlight-migration", import.meta.url))
    const fumadocs = fileURLToPath(new URL("fixtures/migration", import.meta.url))
    const sources = [
      "astro.config.mjs",
      "src/content/docs/index.md",
      "src/content/docs/de/index.md",
      "src/content/docs/guides/start.mdx",
      "src/content/docs/guides/diagram.svg",
      "src/assets/logo.svg",
      "public/example.txt",
      "src/pages/custom.astro",
    ]
    const readSources = Effect.forEach(sources, (file) => {
      return fileSystem.readFile(path.join(starlight, file))
    })
    const before = yield* readSources
    const output = yield* Ref.make("")
    const console = yield* Console.Console
    const run = Command.runWith(migrationCommand, { version: "0.0.0", renderErrors: false })

    const inventory = (arguments_: ReadonlyArray<string>) => {
      return run([...arguments_, "--json"]).pipe(
        Effect.provideService(Console.Console, {
          ...console,
          log: (value) => {
            Effect.runSync(Ref.set(output, String(value)))
          },
        }),
        Effect.andThen(Ref.get(output)),
      )
    }

    const report = yield* inventory([starlight, "--from", "starlight"])
    assert.include(report, '"contentRoot": "src/content/docs"')
    assert.include(report, '"destination": "guides/start.md"')
    assert.include(report, '"route": "/guides/start/"')
    assert.include(report, '"route": "/de/"')
    assert.include(report, '"id": "install"')
    assert.include(report, '"locale": "de"')
    assert.include(report, '"defaultLocale": "root"')
    assert.include(report, '"directory": "guides"')
    assert.include(report, '"link": "https://example.test/help"')
    assert.match(report, /"field": "slug",\s+"value": "setup"/u)
    assert.match(
      report,
      /"code": "mdx-component",\s+"source": "src\/content\/docs\/guides\/start\.mdx",\s+"line": 12/u,
    )
    assert.include(report, "Review a computed or unsupported sidebar entry")
    assert.include(report, "src/pages/custom.astro")
    assert.include(report, "src/content/docs/guides/diagram.svg")
    assert.include(report, "src/assets/logo.svg")
    assert.include(report, '"example.txt"')
    assert.include(report, '"mdx-component": 1')
    assert.deepEqual(yield* readSources, before)

    const old = yield* inventory([path.join(fumadocs, "legacy")])
    assert.include(old, '"section": "Run markers"')
    assert.include(old, '"code": "mdx-component"')
    assert.notInclude(old, '"starlight"')
  }).pipe(Effect.provide(NodeServices.layer))
})
