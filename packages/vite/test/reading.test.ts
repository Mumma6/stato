import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import type { Window } from "happy-dom"
import { build } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect(
  "renders reading navigation, escaped metadata and published search with portable sitemap URLs",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-reading-")

      yield* fileSystem.makeDirectory(join(root, "content/guide"), { recursive: true })
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Example",url:"https://example.com"},base:"/docs/",enhanceContent:false}',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        '---\ntitle: Home\ndescription: Hello "reader" & friends\n---\n[Search](/search/)',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/guide/start.md"),
        "---\ntitle: Start\n---\n## Installation\n\nInstall the package",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/draft.md"),
        "---\ntitle: Secret\ndraft: true\n---\nPrivate material",
      )

      const snapshot = yield* compileSite(root)

      const page = (fileName: string) => {
        return Option.getOrThrow(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === fileName
          }),
        ).html
      }

      const window = yield* windowFor(page("guide/start/index.html"))

      assert.strictEqual(
        window.document.querySelector('[aria-label="Breadcrumbs"] a')?.getAttribute("href"),
        "/docs/",
      )
      assert.strictEqual(
        window.document.querySelector('a[rel="prev"]')?.getAttribute("href"),
        "/docs/",
      )
      assert.strictEqual(
        window.document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
        "https://example.com/docs/guide/start/",
      )
      assert.strictEqual(window.document.querySelectorAll("script").length, 0)

      const home = yield* windowFor(page("index.html"))

      assert.strictEqual(
        home.document.querySelector('meta[name="description"]')?.getAttribute("content"),
        'Hello "reader" & friends',
      )
      assert.include(page("search/index.html"), "Installation")
      assert.notInclude(page("search/index.html"), "Private material")

      const sitemap = Option.getOrThrow(
        Array.findFirst(snapshot.resources, (resource) => {
          return resource.fileName === "sitemap.xml"
        }),
      )

      assert.include(sitemap.content, "https://example.com/docs/guide/start/")
      assert.notInclude(sitemap.content, "/draft/")
      assert.notInclude(sitemap.content, "/search/")

      const preview = yield* compileSite(root, {}, true)

      const draft = Option.getOrThrow(
        Array.findFirst(preview.assets, (asset) => {
          return asset.fileName === "draft/index.html"
        }),
      )

      assert.include(draft.html, 'name="robots" content="noindex"')
      assert.notInclude(draft.html, 'rel="canonical"')
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect("reserves generated routes, validates site origins and supports disabling search", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-reading-config-")

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "content/search.md"),
      "---\ntitle: Custom search\n---\nContent",
    )
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Example"}}',
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, "reserved")
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Example"},search:false}',
    )

    const snapshot = yield* compileSite(root)

    assert.strictEqual(snapshot.assets.length, 1)
    assert.notInclude(snapshot.assets[0]?.html ?? "", "Search documentation")
    assert.include(
      snapshot.resources.find((resource) => {
        return resource.fileName === "search/index.md"
      })?.content ?? "",
      "# Custom search",
    )
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Example",url:"https://example.com/path"},search:false}',
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, "origin")
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Example",url:"invalid"},search:false}',
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, "origin")
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "reloads the search projection and serves its native hydration entry under a deployment base",
  () => {
    return Effect.gen(function* () {
      const { createServer } = yield* Effect.promise(() => {
        return import("vite")
      })

      const { root, fileSystem } = yield* fixture("stato-search-reload-")

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Search fixture"},base:"/docs/"}',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Original search entry\n---\n`__STATO_SEARCH_CLIENT__`",
      )

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            // This fixture checks reload and serving, not background dependency optimization.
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

      const origin = `http://127.0.0.1:${address.port}`

      const readSearch = Effect.tryPromise(() => {
        return fetch(`${origin}/docs/search/`)
      }).pipe(
        Effect.flatMap((response) => {
          return Effect.tryPromise(() => {
            return response.text()
          })
        }),
      )

      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(readSearch)
            },
            { timeout: 10000 },
          )
          .toContain("Original search entry")
      })

      assert.include(yield* readSearch, 'src="/docs/@id/virtual:stato-search"')

      const shared = yield* Effect.tryPromise(() => {
        return fetch(`${origin}/docs/search?q=Original`)
      })
      assert.strictEqual(shared.status, 200)
      assert.include(
        yield* Effect.tryPromise(() => {
          return shared.text()
        }),
        "Original search entry",
      )

      const client = yield* Effect.tryPromise(() => {
        return fetch(`${origin}/docs/@id/virtual:stato-search`)
      })

      assert.strictEqual(client.status, 200)
      assert.include(
        yield* Effect.tryPromise(() => {
          return client.text()
        }),
        "SearchBrowserEntry",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Updated search entry\n---\nNew content",
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(readSearch)
            },
            { timeout: 10000 },
          )
          .toContain("Updated search entry")
      })
      assert.notInclude(yield* readSearch, "Original search entry")
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "links authored guides to their configured edit or pinned source",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-guide-source-")
      const docs = join(root, "docs")
      const mutable = join(root, "current/guides")
      const archived = join(root, "archived/guides")
      const unmapped = join(root, "unmapped/guides")
      const config = join(docs, "stato.config.ts")
      const refSource = "https://example.test/team/sdk/blob/main/definitions.ts"
      const selectionSource = "https://example.test/team/sdk/blob/main/references.ts"
      const prefix = "https://example.test/team/sdk/edit/main/"
      const pinned = "https://example.test/team/sdk/blob/0123456789abcdef/"
      const effect = fileURLToPath(import.meta.resolve("effect"))
      const writeConfig = (baseUrl = prefix, repositoryPath = "packages/SDK guides/日本語 #?%") => {
        return fileSystem.writeFileString(
          config,
          `export default ${JSON.stringify({
            site: { title: "Guide sources" },
            base: "/manual/",
            enhanceContent: false,
            references: "references.ts",
            guideSource: { baseUrl: prefix, repositoryPath: "docs/content" },
            contentMounts: [
              {
                package: "current",
                directory: "../current/guides",
                route: "/sdk/",
                guideSource: { baseUrl, repositoryPath },
              },
              {
                package: "archive",
                directory: "../archived/guides",
                route: "/archive/",
                guideSource: { baseUrl: pinned, mode: "view" },
              },
              { package: "unmapped", directory: "../unmapped/guides", route: "/unmapped/" },
            ],
          })}`,
        )
      }

      yield* Effect.forEach(
        [join(docs, "content"), join(mutable, "setup"), archived, unmapped],
        (directory) => {
          return fileSystem.makeDirectory(directory, { recursive: true })
        },
      )
      yield* fileSystem.writeFileString(join(docs, "content/index.md"), "---\ntitle: Home\n---\n")
      yield* fileSystem.writeFileString(
        join(mutable, "setup/initial.md"),
        "---\ntitle: Install\nguideKey: install\n---\n",
      )
      yield* fileSystem.writeFileString(join(archived, "index.md"), "---\ntitle: Archived\n---\n")
      yield* fileSystem.writeFileString(join(unmapped, "index.md"), "---\ntitle: No mapping\n---\n")
      yield* fileSystem.writeFileString(
        join(docs, "references.ts"),
        `
      import { Schema } from ${JSON.stringify(effect)}
      export default { schemas: [{ name: "Model", title: "Model", route: "/reference/model/", schema: Schema.String,
        referenceSources: { definition: { label: "Definition file", url: ${JSON.stringify(refSource)} },
          selection: { label: "Selection file", url: ${JSON.stringify(selectionSource)} } } }] }
    `,
      )

      const buildSite = Effect.tryPromise(() => {
        return build({ root: docs, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      const read = Effect.fnUntraced(function* (route: string) {
        const window = yield* windowFor(
          yield* fileSystem.readFileString(join(docs, "dist", route, "index.html")),
        )
        assert.strictEqual(window.document.querySelectorAll("script").length, 0)
        return window.document
      })
      const linkFor = (document: Window["document"], label: string) => {
        return [...document.querySelectorAll("a")]
          .find((anchor) => {
            return anchor.textContent === label
          })
          ?.getAttribute("href")
      }

      yield* writeConfig()
      yield* buildSite
      const encoded = `${prefix}packages/SDK%20guides/%E6%97%A5%E6%9C%AC%E8%AA%9E%20%23%3F%25/setup/`

      assert.strictEqual(
        linkFor(yield* read("sdk/setup/initial"), "Edit this guide"),
        `${encoded}initial.md`,
      )
      assert.strictEqual(
        linkFor(yield* read(""), "Edit this guide"),
        `${prefix}docs/content/index.md`,
      )
      const archive = yield* read("archive")
      assert.strictEqual(linkFor(archive, "View source"), `${pinned}index.md`)
      assert.isUndefined(linkFor(archive, "Edit this guide"))
      const absent = yield* read("unmapped")
      assert.isUndefined(linkFor(absent, "Edit this guide"))
      assert.isUndefined(linkFor(absent, "View source"))
      const reference = yield* read("reference/model")
      assert.strictEqual(linkFor(reference, "Definition file"), refSource)
      assert.strictEqual(linkFor(reference, "Selection file"), selectionSource)
      assert.include(
        reference.querySelector(".stato-reference-sources")?.textContent ?? "",
        "Selected in",
      )
      assert.isUndefined(linkFor(reference, "Edit this guide"))

      yield* fileSystem.rename(join(mutable, "setup/initial.md"), join(mutable, "setup/install.md"))
      yield* buildSite
      assert.strictEqual(
        linkFor(yield* read("sdk/setup/install"), "Edit this guide"),
        `${encoded}install.md`,
      )

      yield* writeConfig("javascript:alert(1)")
      assert.include((yield* Effect.flip(compileSite(docs))).message, "baseUrl")
      yield* writeConfig(prefix, "../private")
      assert.include((yield* Effect.flip(compileSite(docs))).message, "repositoryPath")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
