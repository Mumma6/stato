import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { EditionDescriptor } from "@stato/core"
import {
  Array,
  Console,
  Deferred,
  Effect,
  Fiber,
  FileSystem,
  Layer,
  Path,
  Ref,
  Schema,
} from "effect"
import { Command } from "effect/cli"
import { badArgument } from "effect/PlatformError"
import { contractCommand } from "../src/ContractCommand.js"
import { command } from "../src/commands.js"
import { discoveryCommand } from "../src/DiscoveryCommand.js"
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

it.effect("reports saved contract snapshots and enforces an opt-in review policy", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({
      prefix: "stato-contract-command-",
    })
    const owner = "@example/contracts"
    const save = Effect.fnUntraced(function* (
      release: string,
      facts: ReadonlyArray<unknown>,
      retired = false,
    ) {
      const directory = path.join(temporary, release)
      yield* fileSystem.makeDirectory(directory)
      yield* fileSystem.writeFileString(
        path.join(directory, "stato-site.json"),
        '{"version":1,"base":"/manual/sdk/"}',
      )
      yield* fileSystem.writeFileString(
        path.join(directory, "stato-declarations.json"),
        JSON.stringify({
          version: 1,
          format: "stato-declarations",
          packages: [{ name: owner, release: { state: "known", value: release } }],
          records: [
            {
              key: {
                package: owner,
                kind: "schema",
                name: "Reader [SDK]!",
                path: [],
                side: "encoded",
              },
              evidence: [{ kind: "declared", basis: "effect-schema" }],
              citation: { route: "/manual/sdk/reader/" },
              facts,
            },
            ...(retired
              ? [
                  {
                    key: {
                      package: owner,
                      kind: "schema",
                      name: "Reader [SDK]!",
                      path: [{ kind: "field", key: "old_name" }],
                      side: "encoded",
                    },
                    evidence: [{ kind: "declared", basis: "effect-schema" }],
                    citation: { route: "/manual/sdk/reader/", fragment: "field-old_name" },
                    facts: [
                      {
                        kind: "schema-field",
                        displayType: "string",
                        required: false,
                        constraints: [],
                      },
                    ],
                  },
                ]
              : []),
          ],
          edges: [],
        }),
      )

      return directory
    })
    const before = yield* save("1.0.0", [], true)
    const after = yield* save("1.1.0", [{ kind: "schema-limit", reason: "Coverage changed." }])
    const output = yield* Ref.make("")
    const console = yield* Console.Console
    const run = Command.runWith(contractCommand, { version: "0.0.0", renderErrors: false })
    const invoke = (args: ReadonlyArray<string>) => {
      return run([before, "--package", owner, ...args]).pipe(
        Effect.provideService(Console.Console, {
          ...console,
          log: (value) => {
            Effect.runSync(Ref.set(output, String(value)))
          },
        }),
      )
    }

    yield* invoke(["--candidate", after])
    const first = yield* Ref.get(output)
    assert.include(first, '"ok": true')
    assert.include(first, '"coverageChanged": true')
    yield* invoke(["--candidate", after])
    assert.strictEqual(yield* Ref.get(output), first)
    yield* Effect.flip(invoke(["--candidate", after, "--fail-on", "review"]))
    assert.include(yield* Ref.get(output), '"ok": false')
    yield* Effect.flip(
      invoke([
        "--candidate",
        after,
        "--fail-on",
        "review",
        "--format",
        "markdown",
        "--preview-origin",
        "https://preview.example",
      ]),
    )
    const markdown = yield* Ref.get(output)
    assert.include(markdown, "Policy review · failed")
    assert.include(markdown, "## Declaration changes (2)")
    assert.include(markdown, "Reader \\[SDK\\]\\!")
    assert.include(markdown, "(<https://preview.example/manual/sdk/reader/>)")
    assert.match(markdown, /reader\/index\.html#field-old_name>\) · Candidate unavailable/u)

    yield* Effect.flip(invoke([]))
    yield* Ref.set(output, "")
    yield* Effect.flip(invoke(["--candidate", path.join(temporary, "missing")]))
    assert.strictEqual(yield* Ref.get(output), "")
    const failure = path.join(temporary, "check.json")
    yield* fileSystem.writeFileString(
      failure,
      '{"ok":false,"diagnostics":[{"code":"stato.content","source":"guide.md","detail":"A check failed."}]}',
    )
    yield* invoke(["--failed-check", failure])
    assert.include(yield* Ref.get(output), '"state": "incomplete"')
    assert.include(yield* Ref.get(output), "A check failed.")
    yield* invoke(["--failed-check", failure, "--format", "markdown"])
    assert.include(yield* Ref.get(output), "Candidate incomplete")
    assert.include(yield* Ref.get(output), "## Unmatched diagnostics (1)")
    assert.notInclude(yield* Ref.get(output), "https://preview.example")
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "composes inspected edition artifacts offline and refuses collisions",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "stato-compose-editions-",
      })
      const run = Command.runWith(command, { version: "0.0.0", renderErrors: false })
      const prepare = Effect.fnUntraced(function* (
        directory: string,
        version: string,
        base: string,
        lifecycle: string,
      ) {
        const root = path.join(temporary, directory)
        const guide = version === "2.0" ? "get-started" : "start"
        const effect = fileURLToPath(import.meta.resolve("effect"))
        const extra = version === "1.0" ? ", legacy:Schema.String" : ""
        yield* fileSystem.makeDirectory(path.join(root, "content"), { recursive: true })
        yield* fileSystem.writeFileString(
          path.join(root, `content/${guide}.md`),
          "---\ntitle: Start\nguideKey: start\n---\n\n## Install\n\nInstall the package.",
        )
        yield* fileSystem.writeFileString(
          path.join(root, "content/alpha.md"),
          "---\ntitle: Alphabetically first\n---\n\nAn unkeyed guide.",
        )
        yield* fileSystem.writeFileString(
          path.join(root, "references.ts"),
          `import {Schema} from ${JSON.stringify(effect)};
        export default {schemas:[{name:"Settings",schema:Schema.Struct({count:Schema.Number${extra}})}]};`,
        )
        yield* fileSystem.writeFileString(
          path.join(root, "stato.config.ts"),
          `export default {
        site:{title:"Manual"},search:false,enhanceContent:false,references:"references.ts",aliases:{"/earlier/":"/${guide}/"},base:${JSON.stringify(base)},
        edition:{package:"@example/sdk",release:${JSON.stringify(version)},locale:"en",lifecycle:${JSON.stringify(lifecycle)}}
      }`,
        )
        yield* run(["build", "--root", root])
        const dist = path.join(root, "dist")
        const descriptor = path.join(dist, "stato-edition.json")
        yield* fileSystem.writeFileString(
          path.join(root, "stato.config.ts"),
          'throw new Error("Composition must not load this config")',
        )

        return { dist, descriptor }
      })
      const old = yield* prepare("old", "1.0", "/manual/v1/", "archived")
      const next = yield* prepare("next", "2.0", "/manual/v2/", "current")
      const overlap = yield* prepare("overlap", "3.0", "/MANUAL/V1/sub/", "preview")
      const destination = path.join(temporary, "combined")
      const oldOutput = path.join(destination, "manual/v1")
      const nextOutput = path.join(destination, "manual/v2")
      const invoke = (
        target: string,
        first: string,
        second: string,
        defaultBase = "/manual/v2/",
      ) => {
        return run([
          "compose-editions",
          target,
          "--edition",
          first,
          "--edition",
          second,
          "--default-base",
          defaultBase,
        ])
      }

      yield* invoke(destination, old.dist, next.dist)
      for (const [source, copy] of [
        [old, oldOutput],
        [next, nextOutput],
      ] as const) {
        const descriptor = yield* fileSystem.readFileString(source.descriptor)
        assert.strictEqual(
          yield* fileSystem.readFileString(path.join(copy, "stato-edition.json")),
          descriptor,
        )
        const data = Schema.decodeUnknownSync(Schema.fromJsonString(EditionDescriptor))(descriptor)
        yield* Effect.forEach(
          data.files,
          ({ path: file }) => {
            return Effect.gen(function* () {
              assert.deepEqual(
                yield* fileSystem.readFile(path.join(copy, file)),
                yield* fileSystem.readFile(path.join(source.dist, file)),
              )
            })
          },
          { discard: true },
        )
      }
      const catalog = yield* fileSystem.readFileString(
        path.join(destination, "stato-editions.json"),
      )
      assert.include(catalog, '"defaultBase": "/manual/v2/"')
      assert.include(catalog, '"/manual/v1/stato-declarations.json"')
      const chooser = yield* fileSystem.readFileString(
        path.join(destination, "editions/index.html"),
      )
      assert.include(chooser, 'href="/manual/v1/start/"')
      assert.include(chooser, 'href="/manual/v2/get-started/"')
      assert.include(chooser, "current · Default")
      assert.include(chooser, 'href="/manual/v1/earlier/"')
      assert.include(chooser, 'href="/manual/v2/reference/settings/#field-count"')
      assert.include(chooser, "Declaration unavailable · open its parent")
      const previousAlias = yield* fileSystem.readFileString(
        path.join(oldOutput, "earlier/index.html"),
      )
      const anchor = /href="\/editions\/(#page-[a-f0-9]+)"/u.exec(previousAlias)?.[1]
      assert.isDefined(anchor)
      assert.include(chooser, `id="${anchor?.slice(1)}"`)
      assert.notInclude(chooser, "<script")

      assert.include(
        String(yield* Effect.flip(invoke(destination, old.dist, next.dist))),
        "new output directory",
      )
      const failed = path.join(temporary, "failed")
      assert.include(
        String(yield* Effect.flip(invoke(failed, old.dist, old.dist))),
        "Duplicate edition identity",
      )
      assert.include(
        String(yield* Effect.flip(invoke(failed, old.dist, overlap.dist))),
        "Edition bases overlap",
      )
      assert.include(
        String(yield* Effect.flip(invoke(failed, old.dist, next.dist, "/manual/unknown/"))),
        "exact base",
      )
      const descriptor = yield* fileSystem.readFileString(next.descriptor)
      yield* fileSystem.writeFileString(
        next.descriptor,
        descriptor.replace('"/manual/v2/"', '"/other/"'),
      )
      assert.include(
        String(yield* Effect.flip(invoke(failed, old.dist, next.dist))),
        "edition base",
      )
      yield* fileSystem.writeFileString(next.descriptor, descriptor)
      yield* fileSystem.writeFileString(path.join(next.dist, "get-started/index.md"), "changed")
      assert.include(
        String(yield* Effect.flip(invoke(failed, old.dist, next.dist))),
        "Missing or changed edition file",
      )
      assert.isFalse(yield* fileSystem.exists(failed))
      assert.strictEqual(
        yield* fileSystem.readFileString(path.join(destination, "stato-editions.json")),
        catalog,
      )
    }).pipe(Effect.provide(SiteRunner.layer), Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)

it.effect(
  "retries edition updates after failed publication and excludes competing writers",
  () => {
    return Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const temporary = yield* fileSystem.realPath(
        yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-update-editions-" }),
      )
      const run = Command.runWith(command, { version: "0.0.0", renderErrors: false })
      const buildLegacy = Effect.fnUntraced(function* (
        from: string,
        version: string,
        content: string,
      ) {
        const root = path.join(temporary, from)
        const html = `<!doctype html><title>${content}</title>`
        yield* fileSystem.makeDirectory(root)
        yield* fileSystem.writeFileString(path.join(root, "index.html"), html)
        yield* fileSystem.writeFileString(
          path.join(root, "stato-edition.json"),
          JSON.stringify({
            format: "stato-edition",
            version: 1,
            coverage: "legacy",
            edition: {
              package: "@example/sdk",
              release: version,
              lifecycle: "supported",
              locale: "en",
            },
            base: `/manual/v${version}/`,
            producer: { name: "fixture", version: "1" },
            landing: "index.html",
            files: [
              {
                path: "index.html",
                bytes: Buffer.byteLength(html),
                sha256: createHash("sha256").update(html).digest("hex"),
              },
            ],
          }),
        )
        return root
      })
      const previous = yield* buildLegacy("previous", "1", "previous")
      const current = yield* buildLegacy("current", "2", "current")
      const incoming = yield* buildLegacy("incoming", "3", "incoming")
      const competing = yield* buildLegacy("competing", "4", "competing")
      const output = path.join(temporary, "published")
      const compose = (folder: string, extra: ReadonlyArray<string>) => {
        return run([
          "compose-editions",
          folder,
          "--edition",
          previous,
          "--edition",
          current,
          "--default-base",
          "/manual/v2/",
          ...extra,
        ])
      }
      const update = (source: string) => {
        return run(["update-editions", output, "--edition", source])
      }
      yield* compose(output, [])
      const json = path.join(output, "stato-editions.json")
      const html = path.join(output, "editions/index.html")
      const old = path.join(output, "manual/v1/index.html")
      const capture = Effect.all([
        fileSystem.readFileString(json),
        fileSystem.readFileString(html),
        fileSystem.readFileString(old),
      ])
      const before = yield* capture
      const v3 = path.join(output, "manual/v3")

      const staged = yield* Deferred.make<void>()
      const pause = {
        ...fileSystem,
        exists(file: string) {
          return file === path.join(output, "manual")
            ? Deferred.succeed(staged, undefined).pipe(Effect.andThen(Effect.never))
            : fileSystem.exists(file)
        },
      }
      const interrupted = yield* update(incoming).pipe(
        Effect.provideService(FileSystem.FileSystem, pause),
        Effect.forkScoped,
      )
      yield* Deferred.await(staged)
      yield* Fiber.interrupt(interrupted)
      assert.deepEqual(yield* capture, before)
      assert.isFalse(yield* fileSystem.exists(v3))

      const failRename = (destination: string) => {
        return {
          ...fileSystem,
          rename(from: string, to: string) {
            return to === destination
              ? Effect.fail(
                  badArgument({
                    module: "FileSystem",
                    method: "rename",
                    description: "Injected interruption",
                  }),
                )
              : fileSystem.rename(from, to)
          },
        }
      }
      yield* update(incoming).pipe(
        Effect.provideService(FileSystem.FileSystem, failRename(v3)),
        Effect.flip,
      )
      assert.deepEqual(yield* capture, before)
      assert.isFalse(yield* fileSystem.exists(v3))
      yield* update(incoming).pipe(
        Effect.provideService(FileSystem.FileSystem, failRename(json)),
        Effect.flip,
      )
      assert.deepEqual(yield* capture, before)
      assert.isTrue(yield* fileSystem.exists(path.join(v3, "index.html")))

      yield* update(incoming)
      yield* update(incoming)
      const clean = path.join(temporary, "clean")
      yield* compose(clean, ["--edition", incoming])
      const snapshot = (root: string) => {
        return Effect.forEach(
          [
            "stato-editions.json",
            "editions/index.html",
            ...Array.flatMap(["v1", "v2", "v3"], (version) => {
              return [`manual/${version}/index.html`, `manual/${version}/stato-edition.json`]
            }),
          ],
          (file) => {
            return fileSystem.readFile(path.join(root, file))
          },
        )
      }
      assert.deepEqual(yield* snapshot(output), yield* snapshot(clean))

      const conflict = yield* buildLegacy("changed", "3", "changed frozen content")
      assert.include(String(yield* Effect.flip(update(conflict))), "previously frozen bytes")
      const forged = path.join(v3, "stato-edition.json")
      const descriptor = yield* fileSystem.readFileString(forged)
      yield* fileSystem.writeFileString(forged, `${descriptor}\n`)
      assert.include(
        String(yield* Effect.flip(update(competing))),
        "does not match the current catalog",
      )
      yield* fileSystem.writeFileString(forged, descriptor)

      const waiting = yield* Deferred.make<void>()
      const resume = yield* Deferred.make<void>()
      const blockedFs = {
        ...fileSystem,
        rename(from: string, to: string) {
          return to === json
            ? Deferred.succeed(waiting, undefined).pipe(
                Effect.andThen(Deferred.await(resume)),
                Effect.andThen(fileSystem.rename(from, to)),
              )
            : fileSystem.rename(from, to)
        },
      }
      const locked = yield* update(competing).pipe(
        Effect.provideService(FileSystem.FileSystem, blockedFs),
        Effect.forkScoped,
      )
      yield* Deferred.await(waiting)
      const denied = yield* Effect.flip(update(conflict))
      yield* Deferred.succeed(resume, undefined)
      yield* Fiber.join(locked)
      assert.include(String(denied), "edition update lock")
      assert.include(yield* fileSystem.readFileString(json), '"/manual/v4/"')
      assert.strictEqual(yield* fileSystem.readFileString(old), before[2])
      assert.isFalse(
        yield* fileSystem.exists(path.join(temporary, ".published.stato-editions-lock")),
      )
    }).pipe(Effect.provide(SiteRunner.layer), Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)

it.effect("validates discovery manifest paths and requires an exact composed edition", () => {
  return Effect.gen(function* () {
    const run = Command.runWith(discoveryCommand, { version: "0.0.0", renderErrors: false })
    const unsupported = yield* Effect.flip(run(["file:///tmp/stato-site.json"]))
    const ambiguous = yield* Effect.flip(
      run(["http://127.0.0.1:1/stato-editions.json", "--release", "1.0.0"]),
    )
    const standalone = yield* Effect.flip(
      run(["http://127.0.0.1:1/docs/stato-site.json", "--locale", "en"]),
    )

    assert.include(String(unsupported), "Provide an HTTP(S) URL")
    assert.include(String(ambiguous), "requires --edition-package, --release and --locale")
    assert.include(String(standalone), "Edition selectors require")
  }).pipe(Effect.provide(NodeServices.layer))
})
