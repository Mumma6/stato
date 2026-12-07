import { createHash } from "node:crypto"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Effect, Array as EffectArray } from "effect"
import { build, createServer } from "vite"
import { readEditionArtifact } from "../src/EditionArtifact.js"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect("publishes processed pages, discoverable through canonical nested URLs", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-markdown-")
    const write = (file: string, value: string) => {
      return fileSystem.writeFileString(join(root, file), value)
    }
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.makeDirectory(join(root, "public"))
    yield* write("public/cover.svg", "<svg/>")
    const config =
      'site:{title:"Manual",url:"https://example.test"},base:"/manual/",aliases:{"/old/":"/guide/"}'
    yield* write("stato.config.ts", `export default {${config}}`)
    yield* write(
      "content/index.md",
      "---\ntitle: Start\n---\n[Guide](./guide.md?lang=en) and [Setup](./guide.md#setup).",
    )
    yield* write(
      "content/guide.md",
      "---\ntitle: Guide\n---\n## Setup\n\n![Book](/cover.svg)\n\n- [x] Installed\n\n| Key | Value |\n| --- | --- |\n| enabled | true |",
    )
    yield* write("included.sh", "echo published-source\n")
    yield* write("content/copy.md", '---\ntitle: Copy\n---\n\n```sh source="included.sh"\n```')
    yield* write("content/private.md", "---\ntitle: Private\ndraft: true\n---\nHidden")
    const site = yield* compileSite(root)
    const resource = (file: string) => {
      return (
        site.resources.find((entry) => {
          return entry.fileName === file
        })?.content ?? ""
      )
    }
    assert.include(resource("index.md"), "[Guide](/manual/guide/index.md?lang=en)")
    assert.include(resource("index.md"), "[Setup](/manual/guide/#setup)")
    assert.include(resource("guide/index.md"), "![Book](/manual/cover.svg)")
    assert.include(resource("guide/index.md"), "[x] Installed")
    assert.match(resource("guide/index.md"), /\| enabled\s*\| true/)
    assert.include(resource("llms.txt"), "[Guide](https://example.test/manual/guide/index.md)")
    assert.notInclude(resource("llms.txt"), "Private")
    assert.notInclude(resource("llms.txt"), "/old/")
    assert.include(resource("copy/index.md"), "echo published-source")
    assert.notInclude(resource("copy/index.md"), 'source="included.sh"')
    const copy =
      site.assets.find(({ fileName }) => {
        return fileName === "copy/index.html"
      })?.html ?? ""
    assert.include(copy, "data-stato-copy-markdown")
    assert.include(copy, "__STATO_CONTENT_CLIENT__")
    const staticCopy = yield* windowFor(copy)
    assert.isNull(staticCopy.document.querySelector("[data-stato-copy-markdown] button"))

    yield* write("stato.config.ts", `export default {${config},enhanceContent:false}`)
    const noEnhancement = yield* compileSite(root)
    const staticHtml =
      noEnhancement.assets.find(({ fileName }) => {
        return fileName === "copy/index.html"
      })?.html ?? ""
    assert.include(staticHtml, 'href="/manual/copy/index.md"')
    assert.notInclude(staticHtml, "data-stato-copy-markdown")
    assert.notInclude(staticHtml, "__STATO_CONTENT_CLIENT__")
    yield* write("stato.config.ts", `export default {${config}}`)

    for (const name of ["guide/index.html", "old/index.html"]) {
      const window = yield* windowFor(
        site.assets.find((entry) => {
          return entry.fileName === name
        })?.html ?? "",
      )
      for (const selector of [
        'link[rel="alternate"][type="text/markdown"]',
        'a[type="text/markdown"]',
      ]) {
        assert.strictEqual(
          window.document.querySelector(selector)?.getAttribute("href"),
          "/manual/guide/index.md",
        )
      }
    }

    yield* write(
      "content/guide.md",
      "---\ntitle: Guide\n---\n## Setup\n\n[Unpublished](./private.md)",
    )
    const preview = yield* compileSite(root, {}, true)
    assert.isFalse(
      preview.resources.some((entry) => {
        return entry.fileName.endsWith(".md") && entry.fileName !== "copy/index.md"
      }),
    )
    assert.notInclude(
      preview.resources.find((entry) => {
        return entry.fileName === "llms.txt"
      })?.content ?? "",
      "Guide",
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, "draft")

    yield* write("content/guide.md", "---\ntitle: Guide\n---\n## Setup")
    yield* write("public/llms.txt", "Curated reading")
    assert.include((yield* Effect.flip(compileSite(root))).message, "markdownOutput: false")
    yield* write("stato.config.ts", `export default {${config},markdownOutput:false}`)
    const custom = yield* compileSite(root)
    assert.isFalse(
      custom.resources.some((entry) => {
        return entry.fileName === "llms.txt" || entry.fileName.endsWith(".md")
      }),
    )
    assert.notInclude(custom.assets[0]?.html ?? "", "text/markdown")
    assert.isFalse(
      custom.assets.some(({ html }) => {
        return html.includes("data-stato-copy-markdown")
      }),
    )
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "publishes a shared mounted partial with local link origins and recovers in development",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-partials-")
      const docs = join(root, "docs")
      const mount = join(root, "sdk")
      const first = join(mount, "a/index.md")
      const second = join(mount, "b/deep/index.md")
      const primary = join(mount, "shared/setup.partial.md")
      const nested = join(mount, "shared/nested/detail.partial.md")
      const partial = `## Setup\n\nInstructionsV1\n\n[Install](../install.md?from=partial#ready)\n\n[Included heading](#setup-2)\n\n![Main icon](./icon.svg)\n\n::Include{source="./nested/detail.partial.md"}\n`

      yield* Effect.forEach(
        [docs, join(mount, "a"), join(mount, "b/deep"), join(mount, "shared/nested")],
        (directory) => {
          return fileSystem.makeDirectory(directory, { recursive: true })
        },
      )
      yield* fileSystem.writeFileString(
        join(docs, "stato.config.ts"),
        `export default {
      site: { title: "Partial manual" }, base: "/manual/", enhanceContent: false,
      contentMounts: [{ package: "sdk", directory: "../sdk", route: "/sdk/" }]
    }`,
      )
      yield* fileSystem.writeFileString(
        first,
        '---\ntitle: First\n---\n\n## Setup\n\n::Include{source="../shared/setup.partial.md"}\n',
      )
      yield* fileSystem.writeFileString(
        second,
        '---\ntitle: Second\n---\n\n## Setup\n\n::Include{source="../../shared/setup.partial.md"}\n',
      )
      yield* fileSystem.writeFileString(
        join(mount, "install.md"),
        "---\ntitle: Install\n---\n\n## Ready\n",
      )
      yield* fileSystem.writeFileString(
        join(mount, "draft.md"),
        '---\ntitle: Draft\ndraft: true\n---\n\n::Include{source="./not-created.partial.md"}\n',
      )
      yield* fileSystem.writeFileString(primary, partial)
      yield* fileSystem.writeFileString(
        nested,
        "![Nested icon](./icon.svg)\n\nExternal [support](https://example.test/) and [guide directory](../../a/).\n",
      )
      yield* fileSystem.writeFileString(join(mount, "shared/icon.svg"), "<svg>Main</svg>")
      yield* fileSystem.writeFileString(join(mount, "shared/nested/icon.svg"), "<svg>Nested</svg>")
      const buildSite = Effect.tryPromise(() => {
        return build({ root: docs, configFile: false, logLevel: "silent", plugins: [stato()] })
      })

      yield* buildSite
      const snapshot = yield* compileSite(docs)

      assert.include(snapshot.dependencies, primary)
      assert.include(snapshot.dependencies, nested)
      assert.isFalse(
        snapshot.index.documents.some(({ source }) => {
          return source.endsWith(".partial.md")
        }),
      )
      assert.notInclude(yield* fileSystem.readFileString(join(docs, "dist/llms.txt")), "partial.md")
      const search = yield* fileSystem.readFileString(join(docs, "dist/search/index.html"))
      assert.notInclude(search, "InstructionsV1")
      assert.isTrue(
        snapshot.resources.some(({ fileName, content }) => {
          return (
            /_stato-search\/.*shard-[0-9]+\.json$/u.test(fileName) &&
            content.includes("InstructionsV1")
          )
        }),
      )

      yield* Effect.forEach(["a", "b/deep"], (consumer) => {
        return Effect.gen(function* () {
          const route = `sdk/${consumer}/`
          const html = yield* fileSystem.readFileString(join(docs, "dist", route, "index.html"))
          const markdown = yield* fileSystem.readFileString(join(docs, "dist", route, "index.md"))
          const { document } = yield* windowFor(html)
          assert.deepEqual(
            [...document.querySelectorAll("article h2")].map((heading) => {
              return heading.id
            }),
            ["setup", "setup-2"],
          )
          assert.include(html, 'href="/manual/sdk/install/?from=partial#ready"')
          assert.include(markdown, "[Install](/manual/sdk/install/?from=partial#ready)")
          assert.include(markdown, `[Included heading](/manual/${route}#setup-2)`)
          assert.include(markdown, "[guide directory](/manual/sdk/a/index.md)")
          const images = [...document.querySelectorAll("article img")]

          assert.lengthOf(images, 2)
          yield* Effect.forEach(
            images,
            Effect.fnUntraced(function* (image) {
              const url = image.getAttribute("src") ?? ""
              const file = url.slice("/manual/".length)
              const text = yield* fileSystem.readFileString(join(docs, "dist", file))
              assert.strictEqual(
                text,
                image.getAttribute("alt") === "Main icon" ? "<svg>Main</svg>" : "<svg>Nested</svg>",
              )
              assert.include(markdown, `![${image.getAttribute("alt")}](${url})`)
            }),
          )
        })
      })

      yield* fileSystem.writeFileString(nested, '::Include{source="../setup.partial.md"}\n')
      const cycle = yield* Effect.flip(compileSite(docs))
      assert.include(cycle.message, "Circular Markdown include")
      assert.include(
        cycle.message,
        "shared/setup.partial.md → shared/nested/detail.partial.md → shared/setup.partial.md",
      )
      yield* fileSystem.writeFileString(nested, "[Broken](./missing.md)\n")
      const broken = yield* Effect.flip(compileSite(docs))
      assert.include(broken.message, "missing.md")
      assert.include(
        broken.message,
        "b/deep/index.md → shared/setup.partial.md → shared/nested/detail.partial.md",
      )
      yield* fileSystem.writeFileString(nested, "![Nested icon](./icon.svg)\n")
      const outside = yield* fileSystem.makeTempDirectoryScoped({
        prefix: "stato-partial-outside-",
      })
      yield* fileSystem.writeFileString(join(outside, "outside.partial.md"), "Outside body")
      const symbolic = join(mount, "shared/escape.partial.md")
      yield* fileSystem.symlink(join(outside, "outside.partial.md"), symbolic)
      yield* fileSystem.writeFileString(nested, '::Include{source="../escape.partial.md"}\n')
      assert.include((yield* Effect.flip(compileSite(docs))).message, "without symbolic links")
      yield* fileSystem.writeFileString(nested, '::Include{source="../../../outside.partial.md"}\n')
      assert.include((yield* Effect.flip(compileSite(docs))).message, "inside the content root")
      yield* fileSystem.writeFileString(nested, "![Nested icon](./icon.svg)\n")

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root: docs,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            optimizeDeps: { noDiscovery: true, include: [] },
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

      const read = async (route: string) => {
        return (await fetch(`http://127.0.0.1:${address.port}/manual/${route}`)).text()
      }
      const waitFor = (route: string, value: string) => {
        return Effect.tryPromise(() => {
          return expect
            .poll(
              () => {
                return read(route)
              },
              { timeout: 10000 },
            )
            .toContain(value)
        })
      }
      // A draft is read in development, so make its previously skipped partial available.
      yield* fileSystem.writeFileString(join(mount, "not-created.partial.md"), "Draft-only content")
      yield* waitFor("sdk/a/", "InstructionsV1")
      yield* fileSystem.remove(primary)
      yield* waitFor("sdk/a/", "Cannot read Markdown partial")
      yield* fileSystem.writeFileString(
        primary,
        partial.replace("InstructionsV1", "InstructionsV2"),
      )
      yield* Effect.forEach(
        ["sdk/a/", "sdk/b/deep/", "sdk/a/index.md", "sdk/b/deep/index.md"],
        (route) => {
          return waitFor(route, "InstructionsV2")
        },
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              const search = await read("search/")
              const directory = /"directory":"\/manual\/(_stato-search\/v1\/[a-f0-9]{64}\/)"/u.exec(
                search,
              )?.[1]

              return directory === undefined ? "" : read(`${directory}shard-0.json`)
            },
            { timeout: 10000 },
          )
          .toContain("InstructionsV2")
      })
      assert.notInclude(
        yield* Effect.tryPromise(() => {
          return read("sdk/a/")
        }),
        "new ErrorOverlay",
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect("adds static shell actions without changing guide links or adding scripts", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-shell-actions-")
    const config = join(root, "stato.config.ts")
    const settings = 'base:"/manual/",enhanceContent:false,search:false'
    const site = 'title:"Manual",projectLink:{label:"Source",url:"https://example.test/source"}'
    const header = 'headerAction:{label:"Status",url:"https://status.example.test/"}'
    const article = 'afterArticle:{label:"Report an issue",url:"https://example.test/issues"}'

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Manual\nlayout: landing\n---\n[Guide](/guide/)",
    )
    yield* fileSystem.writeFileString(
      join(root, "content/guide.md"),
      "---\ntitle: Guide\n---\nRead this guide.",
    )
    yield* fileSystem.writeFileString(config, `export default {${settings},site:{${site}}}`)

    const baseline = yield* compileSite(root)
    const htmlFor = (snapshot: typeof baseline, fileName: string) => {
      return (
        snapshot.assets.find((entry) => {
          return entry.fileName === fileName
        })?.html ?? ""
      )
    }

    assert.notInclude(htmlFor(baseline, "guide/index.html"), "Report an issue")
    yield* fileSystem.writeFileString(
      config,
      `export default {${settings},site:{${site},${header},${article}}}`,
    )

    const snapshot = yield* compileSite(root)
    const { document } = yield* windowFor(htmlFor(snapshot, "guide/index.html"))
    assert.deepEqual(
      Array.from(document.querySelectorAll("header .stato-project-link"), (link) => {
        return link.textContent
      }),
      ["Source", "Status"],
    )
    assert.equal(document.querySelectorAll("script").length, 0)
    assert.equal(
      document.querySelector("article .stato-reference-note:last-of-type a")?.textContent,
      "Report an issue",
    )
    assert.notInclude(htmlFor(snapshot, "index.html"), "Report an issue")
    assert.notInclude(snapshot.notFoundHtml, "Report an issue")
    assert.include(snapshot.notFoundHtml, "https://status.example.test/")

    const markdown =
      snapshot.resources.find((entry) => {
        return entry.fileName === "guide/index.md"
      })?.content ?? ""
    assert.match(markdown, /\[Report an issue\]\(https:\/\/example\.test\/issues\)\n$/u)
    assert.notInclude(markdown, "https://status.example.test/")

    yield* fileSystem.writeFileString(
      config,
      `export default {${settings},site:{${site},${header.replace("https://status.example.test/", "/status/")}}}`,
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, '["headerAction"]["url"]')
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "publishes bounded release-specific declaration discovery",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-declaration-discovery-")
      const write = (file: string, value: string) => {
        return fileSystem.writeFileString(join(root, file), value)
      }
      const effect = fileURLToPath(import.meta.resolve("effect"))
      const rpc = fileURLToPath(import.meta.resolve("effect/rpc"))
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* write("package.json", '{"type":"module"}')
      yield* write(
        "stato.config.ts",
        'export default {site:{title:"Manual"},base:"/manual/v1/",search:false,enhanceContent:false,references:"references.ts",declarationCatalog:{package:"@example/users",release:"1.0.0"}}',
      )
      yield* write(
        "references.ts",
        `import {Schema} from ${JSON.stringify(effect)};
import {Rpc,RpcGroup} from ${JSON.stringify(rpc)};
const Missing=Schema.TaggedError()("UserNotFound",{message:Schema.String});
const Group=RpcGroup.make(Rpc.make("FindUser",{payload:{id:Schema.String},success:Schema.String,error:Missing}));
export default {schemas:[{name:"Missing",schema:Missing}],
rpcs:[{name:"Users",title:"Users RPC",route:"/rpc/",group:Group,version:"1.0"}]};`,
      )
      yield* Effect.forEach(
        EffectArray.makeBy(20, (index) => {
          return index
        }),
        (index) => {
          return write(
            `content/guide-${index}.md`,
            `---\ntitle: Guide ${index}\nguideKey: guide-${index}\n---\n[Error](@ref/schema:Missing)`,
          )
        },
        { discard: true },
      )
      yield* write(
        "content/long.md",
        `---\ntitle: Long\nguideKey: long\ndescription: ${"x".repeat(12 * 1024)}\n---\nGuide`,
      )
      yield* write(
        "content/draft.md",
        "---\ntitle: Draft\nguideKey: draft\ndraft: true\n---\nWorking draft",
      )
      const snapshot = yield* compileSite(root)
      const resource = (fileName: string, source = snapshot) => {
        return source.resources.find((entry) => {
          return entry.fileName === fileName
        })?.content
      }
      const parse = (fileName: string, source = snapshot) => {
        const content = resource(fileName, source)
        assert.isString(content)
        return JSON.parse(typeof content === "string" ? content : "")
      }
      const { declarationDiscovery: discovery } = parse("stato-site.json")
      expect(discovery).toMatchObject({
        version: 1,
        packages: [{ name: "@example/users", release: "1.0.0" }],
        maximumBytes: 12288,
        maximumEdges: 16,
        omittedRecords: 0,
      })
      assert.match(discovery.directory, /^\/manual\/v1\/stato-facts\/v1\/[a-f0-9]{64}\/$/u)
      const fileFor = (
        kind: string,
        name: string,
        parts: ReadonlyArray<readonly [string, string]>,
        side: string,
        release = "1.0.0",
      ) => {
        const key = JSON.stringify(["@example/users", kind, name, parts, side])
        const id = createHash("sha256")
          .update(JSON.stringify([release, key]))
          .digest("hex")

        return `${discovery.directory.slice("/manual/v1/".length)}${id}.json`
      }
      const method = fileFor("rpc", "Users", [["method", "FindUser"]], "encoded")
      const found = parse(method)
      expect(found).toMatchObject({
        release: "1.0.0",
        citation: { route: "/manual/v1/rpc/", fragment: "finduser" },
        coverage: { record: "included", omittedEdges: 0 },
        edges: expect.arrayContaining([
          expect.objectContaining({
            role: "rpc-error",
            structuralType: expect.stringContaining("UserNotFound"),
            citation: { route: "/manual/v1/rpc/", fragment: "finduser-error" },
          }),
        ]),
      })
      const wire = parse("rpc/openrpc.json")
      assert.isUndefined(wire.methods[0].errors)
      const html =
        snapshot.assets.find(({ fileName }) => {
          return fileName === "rpc/index.html"
        })?.html ?? ""
      assert.isNotNull((yield* windowFor(html)).document.getElementById("finduser-error"))

      const popular = parse(fileFor("schema", "Missing", [], "encoded"))
      assert.lengthOf(popular.edges, 16)
      const oversized = parse(fileFor("guide", "long", [], "none"))
      expect(oversized).toMatchObject({
        citation: { route: "/manual/v1/long/" },
        record: null,
        coverage: { record: "catalog-only" },
      })
      assert.isUndefined(resource(fileFor("guide", "draft", [], "none")))
      assert.isAbove(popular.coverage.omittedEdges, 0)
      assert.isBelow(Buffer.byteLength(JSON.stringify(found)), Buffer.byteLength(html))
      assert.isUndefined(resource(fileFor("rpc", "Users", [["method", "Unknown"]], "encoded")))
      assert.isUndefined(
        resource(fileFor("rpc", "Users", [["method", "FindUser"]], "encoded", "2.0.0")),
      )
      assert.deepEqual(resource(method, yield* compileSite(root)), resource(method))

      yield* fileSystem.makeDirectory(join(root, "public"))
      yield* write("public/stato-facts", "reserved")
      assert.include(
        (yield* Effect.flip(compileSite(root))).message,
        "reserved for declaration discovery",
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)

it.effect(
  "seals independent editions and verifies them without loading source",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-editions-")
      const createEdition = Effect.fnUntraced(function* (version: string, route: string) {
        const project = join(root, version)
        const dist = join(project, "dist")
        const base = `/manual/v${version.split(".")[0]}/`
        yield* fileSystem.makeDirectory(join(project, "content"), { recursive: true })
        yield* fileSystem.makeDirectory(join(project, "public"))
        yield* fileSystem.writeFileString(
          join(project, "public/readme.txt"),
          `raw asset ${version}\n`,
        )
        yield* fileSystem.writeFileString(
          join(project, "content", `${route}.md`),
          "---\ntitle: Start\nguideKey: start\n---\n\n## Install\n\nInstall the package.",
        )
        const effect = fileURLToPath(import.meta.resolve("effect"))
        yield* fileSystem.writeFileString(
          join(project, "references.ts"),
          `import {Schema} from ${JSON.stringify(effect)};
          export default {schemas:[{name:"Settings",schema:Schema.Struct({count:Schema.Number})}]};`,
        )
        const config = `export default {
        site: { title: "Edition" }, base: ${JSON.stringify(base)}, search: false, references:"references.ts",
        edition: { package: "@example/lib", release: ${JSON.stringify(version)}, locale: "en", lifecycle: "supported" }
      }`
        yield* fileSystem.writeFileString(join(project, "stato.config.ts"), config)
        yield* Effect.tryPromise(() => {
          return build({ root: project, configFile: false, logLevel: "silent", plugins: [stato()] })
        })
        const artifact = yield* readEditionArtifact(dist)
        assert.equal(artifact.version, 1)
        assert.equal(artifact.coverage, "indexed")
        assert.equal(artifact.edition.release, version)
        assert.equal(artifact.base, base)
        assert.deepEqual(artifact.producer, { name: "@stato/vite", version: "0.0.0" })
        const publicFile = artifact.files.find(({ path }) => {
          return path === "readme.txt"
        })
        expect(publicFile).toEqual({
          path: "readme.txt",
          bytes: Buffer.byteLength(`raw asset ${version}\n`),
          sha256: createHash("sha256").update(`raw asset ${version}\n`).digest("hex"),
        })
        const site = JSON.parse(yield* fileSystem.readFileString(join(dist, "stato-site.json")))
        assert.equal(site.editionDescriptor, `${base}stato-edition.json`)
        assert.deepEqual(site.edition, artifact.edition)
        assert.equal(site.markdownIndex, `${base}llms.txt`)
        const index = yield* fileSystem.readFileString(join(dist, "llms.txt"))
        assert.include(index, `${base}${route}/index.md`)
        const catalog = JSON.parse(
          yield* fileSystem.readFileString(join(dist, "stato-declarations.json")),
        )
        expect(catalog.records).toContainEqual(
          expect.objectContaining({
            key: { package: "@example/lib", name: "start", kind: "guide", path: [], side: "none" },
            citation: { route: `${base}${route}/` },
          }),
        )

        expect(catalog.records).toContainEqual(
          expect.objectContaining({
            key: {
              package: "@example/lib",
              name: "Settings",
              kind: "schema",
              path: [{ kind: "field", key: "count" }],
              side: "encoded",
            },
            citation: { route: `${base}reference/settings/`, fragment: "field-count" },
          }),
        )
        yield* fileSystem.writeFileString(
          join(project, "references.ts"),
          'throw new Error("An artifact reader must never evaluate references.")',
        )
        yield* fileSystem.writeFileString(
          join(project, "stato.config.ts"),
          'throw new Error("An artifact reader must never evaluate this file.")',
        )
        yield* readEditionArtifact(dist)
        return { artifact, dist, project, config }
      })
      const older = yield* createEdition("1.0.0", "start")
      const newer = yield* createEdition("2.0.0", "get-started")

      const descriptorFile = join(older.dist, "stato-edition.json")
      yield* fileSystem.writeFileString(
        descriptorFile,
        JSON.stringify({ ...older.artifact, version: 99 }),
      )
      assert.include((yield* Effect.flip(readEditionArtifact(older.dist))).message, "99")
      yield* fileSystem.writeFileString(
        descriptorFile,
        JSON.stringify({
          ...older.artifact,
          files: [...older.artifact.files, ...older.artifact.files.slice(0, 1)],
        }),
      )
      assert.include(
        (yield* Effect.flip(readEditionArtifact(older.dist))).message,
        "unique artifact paths",
      )
      yield* fileSystem.writeFileString(descriptorFile, JSON.stringify(older.artifact))
      yield* fileSystem.remove(join(older.dist, "stato.css"))
      assert.include((yield* Effect.flip(readEditionArtifact(older.dist))).message, "stato.css")

      yield* fileSystem.writeFileString(
        join(newer.project, "stato.config.ts"),
        newer.config.replace("site: {", 'declarationCatalog: {package: "other"}, site: {'),
      )
      assert.include(
        (yield* Effect.flip(compileSite(newer.project))).message,
        "the same package and release",
      )

      const legacy = join(root, "legacy")
      const oldHtml = "<!doctype html><title>Old manual</title>"
      yield* fileSystem.makeDirectory(legacy)
      yield* fileSystem.writeFileString(join(legacy, "index.html"), oldHtml)
      yield* fileSystem.writeFileString(
        join(legacy, "stato-edition.json"),
        JSON.stringify({
          format: "stato-edition",
          version: 1,
          coverage: "legacy",
          base: "/manual/legacy/",
          edition: {
            package: "@example/lib",
            release: "0.8.0",
            locale: "en",
            lifecycle: "archived",
          },
          producer: { name: "old static generator", version: "0.8.0" },
          landing: "index.html",
          files: [
            {
              path: "index.html",
              bytes: Buffer.byteLength(oldHtml),
              sha256: createHash("sha256").update(oldHtml).digest("hex"),
            },
          ],
        }),
      )
      assert.equal((yield* readEditionArtifact(legacy)).coverage, "legacy")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)
