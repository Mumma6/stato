import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { build, createServer, preview } from "vite"
import { composeEditions } from "../src/EditionComposition.js"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const configuration = (first = "@ref/schema:Person", custom = true) => {
  return `export default {site:{title:"Manual"},base:"/manual/",enhanceContent:false,references:"references.ts",
navigationTitles:{"/guides/start/":"Start","/guides/":"Guides"},
${custom ? `navigation:[{title:"Contracts <API>",pages:[${JSON.stringify(first)}]},{title:"Learn",pages:["/","/guides/start/"]}],` : ""}}`
}
const references = (route = "/reference/person/") => {
  return `import {Schema} from ${JSON.stringify(effectPath)};export default {schemas:[{name:"Person",title:"Person",route:${JSON.stringify(route)},schema:Schema.Struct({name:Schema.String})}]}`
}
const setup = Effect.fn("test.navigationFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-navigation-")
  yield* fileSystem.makeDirectory(join(root, "content/guides"), { recursive: true })
  yield* fileSystem.makeDirectory(join(root, "node_modules"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration())
  yield* fileSystem.writeFileString(join(root, "references.ts"), references())
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    "---\ntitle: Home\n---\n[Guide](/guides/start/)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guides/start.md"),
    "---\ntitle: Getting started\n---\n[Person](@ref/schema:Person)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guides/extra.md"),
    "---\ntitle: Extra reading\n---\n[Person](@ref/schema:Person)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/draft.md"),
    "---\ntitle: Draft\ndraft: true\n---\nPreview",
  )

  return { root, fileSystem }
})

it.effect(
  "builds ordered static navigation and grouped breadcrumbs while keeping unlisted content published and searchable",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* Effect.tryPromise(() => {
        return build({
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [stato({ configFile: "manual.config.ts" })],
        })
      })
      const reference = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/reference/person/index.html")),
      )
      const sidebar = reference.document.querySelector('nav[aria-label="Documentation pages"]')
      assert.deepEqual(
        Array.map(Array.fromIterable(sidebar?.querySelectorAll("a") ?? []), (link) => {
          return link.getAttribute("href")
        }),
        ["/manual/reference/person/", "/manual/", "/manual/guides/start/"],
      )
      assert.include(sidebar?.textContent ?? "", "Contracts <API>")
      assert.notInclude(sidebar?.textContent ?? "", "Extra reading")
      assert.strictEqual(
        sidebar?.querySelector("details[open] > summary")?.textContent,
        "Contracts <API>",
      )
      assert.strictEqual(
        sidebar?.querySelector("details:not([open]) > summary")?.textContent,
        "Learn",
      )
      assert.strictEqual(
        sidebar?.querySelector('a[aria-current="page"]')?.getAttribute("href"),
        "/manual/reference/person/",
      )
      assert.include(
        reference.document.querySelector('nav[aria-label="Breadcrumbs"]')?.textContent ?? "",
        "Contracts <API>",
      )
      assert.include(
        reference.document.querySelector('aside[aria-label="Linked from"]')?.textContent ?? "",
        "Extra reading",
      )
      assert.strictEqual(reference.document.querySelectorAll("script").length, 0)
      const guide = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/guides/start/index.html")),
      )
      assert.strictEqual(guide.document.querySelector("h1")?.textContent, "Getting started")
      assert.include(
        guide.document.querySelector('nav[aria-label="Breadcrumbs"]')?.textContent ?? "",
        "Learn",
      )
      assert.strictEqual(
        guide.document.querySelector('a[rel="prev"]')?.getAttribute("href"),
        "/manual/",
      )
      assert.isNull(guide.document.querySelector('a[rel="next"]'))
      const omitted = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/guides/extra/index.html")),
      )
      assert.strictEqual(omitted.document.querySelector("h1")?.textContent, "Extra reading")
      assert.isNotNull(omitted.document.querySelector('nav[aria-label="Breadcrumbs"]'))
      assert.isNull(omitted.document.querySelector('nav[aria-label="Reading navigation"]'))
      const search = yield* fileSystem.readFileString(join(root, "dist/search/index.html"))
      assert.include(search, "Extra reading")
      assert.notInclude(search, ">Draft<")
      const snapshot = yield* compileSite(root, { configFile: "manual.config.ts" })
      assert.lengthOf(snapshot.index.documents, 4)
      assert.isTrue(
        Option.isSome(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === "guides/extra/index.html"
          }),
        ),
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.live(
  "reloads navigation, reports invalid selections with their config field and preserves stable reference moves",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato({ configFile: "manual.config.ts" })],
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

      const read = Effect.fn("test.readNavigation")(function* (path = "reference/person/") {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/manual/${path}`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      assert.include(yield* read(), "Contracts &lt;API&gt;")
      yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration("/missing/"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read())
            },
            { timeout: 10000 },
          )
          .toContain("navigation[0].pages[0]")
      })
      const invalid = yield* compileSite(root, { configFile: "manual.config.ts" }).pipe(Effect.flip)
      assert.include(invalid.message, `${join(root, "manual.config.ts")}:navigation[0].pages[0]`)
      yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration())
      yield* fileSystem.writeFileString(join(root, "references.ts"), references("/person/"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read("person/"))
            },
            { timeout: 10000 },
          )
          .toContain('href="/manual/person/"')
      })
      yield* fileSystem.writeFileString(
        join(root, "manual.config.ts"),
        configuration("@ref/schema:Person", false),
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read("person/"))
            },
            { timeout: 10000 },
          )
          .not.toContain("Contracts &lt;API&gt;")
      })
      const restored = yield* read("person/")
      assert.include(restored, "Extra reading")
      assert.include(restored, ">Guides<")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 40000 },
)

it.effect(
  "uses mounted directory metadata in the shared reading order",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-mounted-nav-")
      const docs = join(root, "docs")
      const alpha = join(root, "alpha/guides")
      const beta = join(root, "beta/guides")
      const alphaNav = join(alpha, "nav.json")
      const betaNav = join(beta, "nav.json")

      yield* Effect.forEach(
        [join(alpha, "advanced"), beta, join(docs, "content/learning/alpha")],
        (directory) => {
          return fileSystem.makeDirectory(directory, { recursive: true })
        },
      )
      yield* fileSystem.writeFileString(
        join(docs, "stato.config.ts"),
        `export default {
      site: { title: "Mounted navigation" }, base: "/manual/", enhanceContent: false,
      navigation: { directoryMetadata: "nav.json", unlisted: "omit" },
      contentMounts: [
        { package: "alpha", directory: "../alpha/guides", route: "/learning/alpha/" },
        { package: "beta", directory: "../beta/guides", route: "/learning/beta/" }
      ]
    }`,
      )
      yield* Effect.forEach(
        [
          [alpha, "first", "Alpha first"],
          [alpha, "last", "Alpha last"],
          [alpha, "advanced/guide", "Advanced guide"],
          [alpha, "omitted", "Omitted guide"],
          [beta, "first", "Beta first"],
          [beta, "last", "Beta last"],
          [join(docs, "content/learning/alpha"), "foreign", "Different source root"],
        ] as const,
        ([directory, file, title]) => {
          return fileSystem.writeFileString(
            join(directory, `${file}.md`),
            `---\ntitle: ${title}\n---\n`,
          )
        },
      )
      yield* fileSystem.writeFileString(
        join(beta, "draft.md"),
        "---\ntitle: Beta draft\ndraft: true\n---\n",
      )
      const writeAlpha = (items: ReadonlyArray<string | { readonly directory: string }>) => {
        return fileSystem.writeFileString(
          alphaNav,
          JSON.stringify({ title: "Alpha package", items }),
        )
      }
      const alphaItems = ["last", { directory: "advanced" }, "first"]
      yield* writeAlpha(alphaItems)
      yield* fileSystem.writeFileString(
        join(alpha, "advanced/nav.json"),
        '{"title":"Advanced","items":["guide"]}',
      )
      const automatic = yield* compileSite(docs)
      const automaticBeta = automatic.index.navigation[0]?.children[1]

      expect(
        automaticBeta?.children.map(({ title }) => {
          return title
        }),
      ).toEqual(["Beta first", "Beta last"])
      yield* fileSystem.writeFileString(
        betaNav,
        '{"title":"Beta package","items":["last","first"]}',
      )

      const competingNav = join(docs, "content/learning/alpha/nav.json")
      yield* fileSystem.writeFileString(competingNav, '{"title":"Competing metadata"}')
      const conflict = yield* Effect.flip(compileSite(docs))
      expect(conflict.message).toContain(competingNav)
      expect(conflict.message).toContain(alphaNav)
      yield* fileSystem.remove(competingNav)

      yield* writeAlpha(["last", "last"])
      expect((yield* Effect.flip(compileSite(docs))).message).toContain(`${alphaNav}:items[1]`)
      yield* writeAlpha(["foreign"])
      expect((yield* Effect.flip(compileSite(docs))).message).toContain(`${alphaNav}:items[0]`)
      yield* writeAlpha(alphaItems)
      yield* fileSystem.writeFileString(betaNav, '{"items":["draft"]}')
      expect((yield* Effect.flip(compileSite(docs))).message).toContain(
        "The selected document is a draft",
      )
      yield* fileSystem.writeFileString(
        betaNav,
        '{"title":"Beta package","items":["last","first"]}',
      )

      yield* Effect.tryPromise(() => {
        return build({ root: docs, configFile: false, logLevel: "silent", plugins: [stato()] })
      })

      const from = "learning/alpha/first/"
      const assertTree = Effect.fnUntraced(function* (html: string) {
        const window = yield* windowFor(html)
        const sidebar = window.document.querySelector('nav[aria-label="Documentation pages"]')

        expect(
          [...(sidebar?.querySelectorAll("a") ?? [])].map((link) => {
            return link.getAttribute("href")
          }),
        ).toEqual([
          "/manual/learning/alpha/last/",
          "/manual/learning/alpha/advanced/guide/",
          "/manual/learning/alpha/first/",
          "/manual/learning/beta/last/",
          "/manual/learning/beta/first/",
        ])
        expect(
          window.document.querySelector('nav[aria-label="Breadcrumbs"]')?.textContent,
        ).toContain("Alpha package")

        return window.document.querySelector('a[rel="next"]')?.getAttribute("href")
      })
      const verify = Effect.fnUntraced(function* (origin: string) {
        const read = (path: string) => {
          return Effect.tryPromise(() => {
            return fetch(`${origin}${path}`)
          }).pipe(
            Effect.flatMap((response) => {
              return Effect.tryPromise(() => {
                return response.text()
              })
            }),
          )
        }
        const next = yield* assertTree(yield* read(`/manual/${from}`))

        expect(next).toBe("/manual/learning/beta/last/")
        expect(yield* read(next ?? "")).toContain("Beta last")
        const omitted = yield* windowFor(yield* read("/manual/learning/alpha/omitted/"))

        expect(omitted.document.querySelector("h1")?.textContent).toBe("Omitted guide")
        expect(omitted.document.querySelector('nav[aria-label="Reading navigation"]')).toBeNull()

        return read
      })
      const originOf = (server: Pick<import("node:http").Server, "address"> | null) => {
        const address = server?.address()

        return !address || typeof address === "string"
          ? Effect.die("Expected a listening server")
          : Effect.succeed(`http://127.0.0.1:${address.port}`)
      }
      yield* Effect.scoped(
        Effect.gen(function* () {
          const server = yield* Effect.acquireRelease(
            Effect.tryPromise(() => {
              return preview({
                root: docs,
                configFile: false,
                base: "/manual/",
                logLevel: "silent",
                preview: { host: "127.0.0.1", port: 0 },
              })
            }),
            (server) => {
              return Effect.promise(() => {
                return server.close()
              })
            },
          )
          yield* verify(yield* originOf(server.httpServer))
        }),
      )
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
      const read = yield* verify(yield* originOf(server.httpServer))
      yield* fileSystem.writeFileString(
        betaNav,
        '{"title":"Beta package","items":["first","last"]}',
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            async () => {
              const html = await Effect.runPromise(read(`/manual/${from}`))
              return /<a[^>]*rel="next"[^>]*href="\/manual\/learning\/beta\/first\/"|<a[^>]*href="\/manual\/learning\/beta\/first\/"[^>]*rel="next"/.test(
                html,
              )
            },
            { timeout: 10000 },
          )
          .toBe(true)
      })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "offers same-release language destinations and distinguishes translation gaps",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-language-editions-")
      const createEdition = Effect.fnUntraced(function* (
        release: string,
        locale: string,
        pages: ReadonlyArray<readonly [string, string, string, string?]>,
      ) {
        const base = `/manual/v${release}/${locale}/`
        const project = join(root, release, locale)
        yield* fileSystem.makeDirectory(join(project, "content"), { recursive: true })
        const config = {
          site: { title: "Manual" },
          base,
          search: false,
          enhanceContent: false,
          edition: { package: "@test/manual", release, locale, lifecycle: "supported" },
        }
        yield* fileSystem.writeFileString(
          join(project, "stato.config.ts"),
          `export default ${JSON.stringify(config)}`,
        )
        yield* Effect.forEach(pages, ([route, title, guideKey, evidence]) => {
          return fileSystem.writeFileString(
            join(project, "content", `${route}.md`),
            `---\ntitle: ${title}\nguideKey: ${guideKey}\n${evidence ?? ""}---\n\nGuide text.\n`,
          )
        })
        yield* Effect.tryPromise(() => {
          return build({ root: project, configFile: false, logLevel: "silent", plugins: [stato()] })
        })
        return join(project, "dist")
      })

      const v1 = yield* createEdition("1", "en", [["start", "Start", "start"]])
      const v2 = yield* createEdition("2", "en", [
        ["start", "Start", "start", "sourceRevision: start-2026-02\n"],
        ["install", "Install", "install", "sourceRevision: install-2026-02\n"],
        ["deploy", "Deploy", "deploy"],
      ])
      const sv = yield* createEdition("2", "sv", [
        [
          "kom-igang",
          "Kom igång",
          "start",
          "translatedFromLocale: en\ntranslatedFromRevision: start-2026-02\n",
        ],
        [
          "installera",
          "Installera",
          "install",
          "translatedFromLocale: en\ntranslatedFromRevision: install-2026-01\n",
        ],
        ["publicera", "Publicera", "unrelated"],
      ])
      const output = join(root, "composed")
      yield* composeEditions(output, [v1, v2, sv], "/manual/v2/en/")
      const html = yield* fileSystem.readFileString(join(output, "editions/index.html"))
      const { document } = yield* windowFor(html)
      const destinations = Array.map(
        Array.fromIterable(document.querySelectorAll("li[data-language-state]")),
        (item) => {
          return [
            item.getAttribute("data-language-state"),
            item.querySelector("a")?.getAttribute("href"),
          ]
        },
      )
      expect(destinations).toEqual(
        expect.arrayContaining([
          ["edition-unavailable", "/manual/v1/en/start/"],
          ["translated", "/manual/v2/sv/kom-igang/"],
          ["stale", "/manual/v2/sv/installera/"],
          ["missing", "/manual/v2/en/deploy/"],
          ["translated", "/manual/v2/en/start/"],
          ["missing", "/manual/v2/sv/publicera/"],
        ]),
      )
      assert.equal(destinations.length, 7)
      for (const [state, href] of destinations) {
        assert.isString(href)
        const release = href?.split("/")[2]
        assert.isTrue(state === "edition-unavailable" ? release === "v1" : release === "v2")
        const file = join(output, href?.slice(1) ?? "", "index.html")
        assert.isTrue(yield* fileSystem.exists(file))
      }
      const original = yield* fileSystem.readFileString(join(v1, "start/index.html"))
      assert.equal(
        yield* fileSystem.readFileString(join(output, "manual/v1/en/start/index.html")),
        original,
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "uses the selected mounted section for the sidebar, breadcrumbs and reading order",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-section-navigation-")
      const docs = join(root, "docs")
      yield* fileSystem.makeDirectory(join(docs, "content"), { recursive: true })
      const sections = [
        { id: "sdk", title: "SDK", root: "/sdk/" },
        { id: "ops", title: "Operations", root: "/ops/" },
      ]
      const config = {
        site: { title: "Workspace manual" },
        base: "/manual/v3/",
        edition: { package: "@test/manual", release: "3.0.0", locale: "en", lifecycle: "current" },
        search: false,
        enhanceContent: false,
        navigation: { directoryMetadata: "nav.json" },
        shortcuts: [{ title: "About the manual", target: "/" }],
        contentMounts: ["sdk", "ops"].map((id) => {
          return { package: id, directory: `../${id}`, route: `/${id}/` }
        }),
        navigationSections: sections,
      }
      const configure = (options: object = config) => {
        return fileSystem.writeFileString(
          join(docs, "stato.config.ts"),
          `export default ${JSON.stringify(options)}`,
        )
      }
      yield* configure()
      yield* fileSystem.writeFileString(
        join(docs, "content/index.md"),
        "---\ntitle: Manual introduction\n---\n\nRead the manual.\n",
      )
      for (const [id, label] of [
        ["sdk", "SDK"],
        ["ops", "Operations"],
      ] as const) {
        const guides = join(root, id)
        yield* fileSystem.makeDirectory(guides)
        yield* fileSystem.writeFileString(
          join(guides, "nav.json"),
          JSON.stringify({ title: label, collapsed: true, items: ["first", "last"] }),
        )
        for (const [file, title] of [
          ["index", label],
          ["first", `${label} first`],
          ["last", `${label} last`],
        ] as const) {
          const link = id === "sdk" && file === "last" ? "\n[Operations overview](/ops/)" : ""
          yield* fileSystem.writeFileString(
            join(guides, `${file}.md`),
            `---\ntitle: ${title}\n---\n${link}\n`,
          )
        }
      }

      const read = yield* compileSite(docs)
      const page = (file: string) => {
        return windowFor(
          read.assets.find((asset) => {
            return asset.fileName === file
          })?.html ?? "",
        )
      }
      const { document: sdk } = yield* page("sdk/last/index.html")
      const { document: operations } = yield* page("ops/index.html")
      const { document: introduction } = yield* page("index.html")
      const scopes = 'nav[aria-label="Documentation sections"]'
      const pages = 'nav[aria-label="Documentation pages"]'
      assert.equal(sdk.querySelector(`${scopes} [aria-current="true"]`)?.textContent, "SDK")
      assert.equal(
        sdk.querySelector(`${scopes} a[href="/manual/v3/ops/"]`)?.textContent,
        "Operations",
      )
      assert.equal(sdk.querySelector(`${pages} a[aria-current="page"]`)?.textContent, "SDK last")
      assert.isNotNull(sdk.querySelector(`${pages} details[open]`))
      assert.notInclude(sdk.querySelector(pages)?.textContent ?? "", "Operations")
      assert.equal(
        sdk.querySelector('nav[aria-label="Breadcrumbs"] a')?.getAttribute("href"),
        "/manual/v3/sdk/",
      )
      assert.equal(
        sdk.querySelector('a[rel="prev"]')?.getAttribute("href"),
        "/manual/v3/sdk/first/",
      )
      assert.isNull(sdk.querySelector('a[rel="next"]'))
      assert.isNotNull(sdk.querySelector('article a[href="/manual/v3/ops/"]'))
      assert.equal(
        operations.querySelector(`${scopes} [aria-current="true"]`)?.textContent,
        "Operations",
      )
      assert.notInclude(operations.querySelector(pages)?.textContent ?? "", "SDK")
      assert.equal(
        operations.querySelector('a[rel="next"]')?.getAttribute("href"),
        "/manual/v3/ops/first/",
      )
      assert.isNull(operations.querySelector('a[rel="prev"]'))
      assert.isNull(introduction.querySelector(`${scopes} [aria-current]`))
      assert.equal(
        introduction.querySelector('nav[aria-label="Shortcuts"] a')?.getAttribute("href"),
        "/manual/v3/",
      )

      yield* configure({
        ...config,
        navigationSections: [...sections, { id: "again", title: "Repeated root", root: "/sdk/" }],
      })
      assert.include((yield* Effect.flip(compileSite(docs))).message, "only one section")
      yield* configure({
        ...config,
        navigation: { ...config.navigation, items: [{ directory: "sdk" }, { directory: "sdk" }] },
      })
      assert.include(
        (yield* Effect.flip(compileSite(docs))).message,
        "already selected in navigation",
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 20000 },
)

it.effect(
  "bounds the active sidebar and publishes the complete script-free navigation tree",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-navigation-directory-")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Manual"},base:"/manual/v3/",enhanceContent:false,search:false}',
      )

      for (const section of ["first", "middle", "last"]) {
        const folder = join(root, "content", section)
        yield* fileSystem.makeDirectory(folder, { recursive: true })
        for (const page of Array.range(1, 34)) {
          yield* fileSystem.writeFileString(
            join(folder, `guide-${page}.md`),
            `---\ntitle: ${section} guide ${page}\n---\n\n## Example\n\nShort guide.`,
          )
        }
      }

      const compiled = yield* compileSite(root)
      const directory = compiled.assets.find(({ fileName }) => {
        return fileName === "_stato-nav/index.html"
      })
      const article = compiled.assets.find(({ fileName }) => {
        return fileName === "middle/guide-20/index.html"
      })
      assert.isDefined(directory)
      assert.isDefined(article)

      const { document } = yield* windowFor(article?.html ?? "")
      const sidebar = document.querySelector("#sidebar")
      assert.equal(sidebar?.querySelector("details[open] > summary")?.textContent, "middle")
      assert.equal(
        sidebar?.querySelector('a[aria-current="page"]')?.getAttribute("href"),
        "/manual/v3/middle/guide-20/",
      )
      assert.isAtMost(sidebar?.querySelectorAll("a").length ?? 0, 13)
      assert.isNotNull(sidebar?.querySelector('a[href="/manual/v3/_stato-nav/"]'))

      const directoryWindow = yield* windowFor(directory?.html ?? "")
      const links = directoryWindow.document.querySelectorAll("nav a")
      assert.lengthOf(links, 102)
      for (const section of ["first", "middle", "last"]) {
        assert.isNotNull(
          directoryWindow.document.querySelector(`a[href="/manual/v3/${section}/guide-34/"]`),
        )
      }
      assert.isNull(directoryWindow.document.querySelector("script"))

      yield* fileSystem.makeDirectory(join(root, "public/_stato-nav"), { recursive: true })
      yield* fileSystem.writeFileString(join(root, "public/_stato-nav/existing.txt"), "existing")
      assert.include((yield* Effect.flip(compileSite(root))).message, "reserved")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 20000 },
)
