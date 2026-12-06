import { join } from "node:path"
import { assert, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { build, createServer } from "vite"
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
      assert.include(search, "InstructionsV1")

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
        ["sdk/a/", "sdk/b/deep/", "sdk/a/index.md", "sdk/b/deep/index.md", "search/"],
        (route) => {
          return waitFor(route, "InstructionsV2")
        },
      )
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
