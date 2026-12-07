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
      const search = page("search/index.html")
      assert.include(search, "/docs/_stato-search/v1/")
      assert.notInclude(search, "Installation")
      const shards = snapshot.resources.filter(({ fileName }) => {
        return fileName.startsWith("_stato-search/") && /shard-[0-9]+\.json$/u.test(fileName)
      })
      assert.isTrue(
        shards.some(({ content }) => {
          return content.includes("Installation")
        }),
      )
      assert.isFalse(
        shards.some(({ content }) => {
          return content.includes("Private material")
        }),
      )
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

it.effect("loads the shortcut without depending on Markdown output or embedded content", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-search-shortcut-")
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Plain guide\n---\n\nRead the guide.\n",
    )
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Manual"},markdownOutput:false}',
    )
    const compiled = yield* compileSite(root)
    const page = compiled.assets.find(({ fileName }) => {
      return fileName === "index.html"
    })
    assert.include(page?.html ?? "", "data-stato-search-shortcut")
    assert.include(page?.html ?? "", "__STATO_CONTENT_CLIENT__")
  }).pipe(Effect.provide(testLayer))
})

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
    assert.isFalse(
      snapshot.resources.some(({ fileName }) => {
        return fileName.startsWith("_stato-search/")
      }),
    )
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

      const originalSearch = yield* readSearch
      const originalDirectory = /"directory":"(\/docs\/_stato-search\/v1\/[a-f0-9]{64}\/)"/u.exec(
        originalSearch,
      )?.[1]
      assert.isDefined(originalDirectory)
      const getShard = (directory: string | undefined) => {
        return Effect.tryPromise(async () => {
          const response = await fetch(`${origin}${directory}shard-0.json`)

          assert.equal(response.status, 200)

          return response.text()
        })
      }
      assert.include(yield* getShard(originalDirectory), "__STATO_SEARCH_CLIENT__")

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
      const updatedSearch = yield* readSearch
      assert.notInclude(updatedSearch, "Original search entry")
      const updatedDirectory = /"directory":"(\/docs\/_stato-search\/v1\/[a-f0-9]{64}\/)"/u.exec(
        updatedSearch,
      )?.[1]
      assert.isDefined(updatedDirectory)
      assert.notEqual(updatedDirectory, originalDirectory)
      const updatedShard = yield* getShard(updatedDirectory)
      assert.include(updatedShard, "New content")
      assert.notInclude(updatedShard, "__STATO_SEARCH_CLIENT__")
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

it.effect(
  "publishes reciprocal verified alternates and right-to-left document attributes",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-language-head-")
      const locales = ["en", "ar"] as const
      const config = (locale: (typeof locales)[number]) => {
        return {
          site: { title: "Test manual", url: "https://example.com" },
          base: `/manual/v2/${locale}/`,
          edition: { package: "@test/manual", release: "2.0.0", locale, lifecycle: "supported" },
          enhanceContent: false,
          readerMessages:
            locale === "ar" ? { locale, shell: { skipToContent: "انتقل إلى المحتوى" } } : undefined,
        }
      }
      const projects = locales.map((locale) => {
        return join(root, locale)
      })
      const discovery = projects.map((project) => {
        return join(project, "discovery")
      })
      for (const locale of locales) {
        const project = join(root, locale)
        yield* fileSystem.makeDirectory(join(project, "content"), { recursive: true })
        yield* fileSystem.writeFileString(
          join(project, "stato.config.ts"),
          `export default ${JSON.stringify(config(locale))}`,
        )
        const name = locale === "en" ? "start" : "bidaya"
        yield* fileSystem.writeFileString(
          join(project, "content", `${name}.md`),
          `---\ntitle: ${name}\nguideKey: start\n---\n\n# Example\n\n\`\`\`ts\nconst value = 'x'\n\`\`\`\n`,
        )
        if (locale === "en") {
          yield* fileSystem.writeFileString(
            join(project, "content", "extra.md"),
            "---\ntitle: Extra\nguideKey: extra\n---\n\nNo translation.\n",
          )
        }
        yield* Effect.tryPromise(() => {
          return build({
            root: project,
            configFile: false,
            logLevel: "silent",
            build: { outDir: "discovery" },
            plugins: [stato()],
          })
        })
        yield* fileSystem.writeFileString(
          join(project, "stato.config.ts"),
          `export default ${JSON.stringify({ ...config(locale), editionAlternates: discovery })}`,
        )
      }

      for (const locale of locales) {
        const project = join(root, locale)
        const compiled = yield* compileSite(project)
        const route = locale === "en" ? "start" : "bidaya"
        const article = compiled.assets.find(({ fileName }) => {
          return fileName === `${route}/index.html`
        })
        const { document } = yield* windowFor(article?.html ?? "")
        assert.equal(document.documentElement.lang, locale)
        assert.equal(document.documentElement.dir, locale === "ar" ? "rtl" : "ltr")
        const head = document.head
        assert.equal(
          head.querySelector('link[rel="canonical"]')?.getAttribute("href"),
          `https://example.com/manual/v2/${locale}/${route}/`,
        )
        expect(
          Array.map(Array.fromIterable(head.querySelectorAll("link[hreflang]")), (link) => {
            return [link.getAttribute("hreflang"), link.getAttribute("href")]
          }),
        ).toEqual([
          ["ar", "https://example.com/manual/v2/ar/bidaya/"],
          ["en", "https://example.com/manual/v2/en/start/"],
        ])
        assert.include(
          compiled.notFoundHtml,
          `<html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}">`,
        )
        if (locale === "en") {
          const extra = compiled.assets.find(({ fileName }) => {
            return fileName === "extra/index.html"
          })
          assert.notInclude(extra?.html ?? "", "hreflang")
        }
      }

      const english = join(root, "en")
      yield* fileSystem.rename(
        join(english, "content/start.md"),
        join(english, "content/renamed.md"),
      )
      assert.include(
        (yield* Effect.flip(compileSite(english))).message,
        "Rebuild the discovery artifacts",
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
