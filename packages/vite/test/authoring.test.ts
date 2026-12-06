import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { createServer } from "vite"
import { compileSite, parsePage, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const components = `---
title: Components
---
:::Callout{tone="tip" title="Read carefully"}
A helpful note.
:::
:::Card{title="Start here" href="/"}
Read the guide.
:::
::::Steps
:::Step{title="Install"}
Install the package.
:::
::::
::::Tabs{label="Installation"}
:::Tab{title="pnpm"}
\`\`\`sh
pnpm install
\`\`\`
:::
:::Tab{title="npm"}
\`\`\`sh
npm install
\`\`\`
:::
::::
\`\`\`ts
const greeting = "<safe>"
\`\`\`
\`\`\`unknown-language
plain text
\`\`\`
`

it.effect(
  "renders all content without scripts, validates component links and highlights escaped code with theme tokens",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-authoring-")
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "content/index.md"), components)
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Components"},base:"/docs/",enhanceContent:false,search:false,styles:["custom.css"]}',
      )
      yield* fileSystem.writeFileString(
        join(root, "custom.css"),
        ":root { --stato-radius: 0.75rem; }",
      )

      const snapshot = yield* compileSite(root)
      assert.isTrue(snapshot.css.endsWith(":root { --stato-radius: 0.75rem; }"))
      assert.include(snapshot.dependencies, join(root, "custom.css"))

      const html = Option.getOrThrow(Array.head(snapshot.assets)).html
      const window = yield* windowFor(html)

      assert.strictEqual(window.document.querySelectorAll("script").length, 0)
      assert.include(window.document.body.textContent, "pnpm install")
      assert.include(window.document.body.textContent, "npm install")
      assert.strictEqual(
        window.document.querySelector(".stato-content-card a")?.getAttribute("href"),
        "/docs/",
      )
      assert.strictEqual(
        window.document.querySelector(".stato-steps li .stato-step-title")?.textContent,
        "Install",
      )
      assert.include(html, "var(--stato-code-token-keyword)")
      assert.notInclude(html, "<safe>")
      assert.include(
        window.document.querySelector('code[data-language="typescript"]')?.textContent ??
          window.document.querySelector('code[data-language="ts"]')?.textContent ??
          "",
        "<safe>",
      )
      assert.strictEqual(
        window.document.querySelector('code[data-language="unknown-language"]')?.textContent,
        "plain text",
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Components"}}',
      )
      const enhanced = yield* compileSite(root)
      assert.include(enhanced.assets[0]?.html ?? "", "__STATO_CONTENT_CLIENT__")
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        components.replace('href="/"', 'href="/missing/"'),
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "/missing/")
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect("reports invalid component attributes and composition with their source", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        ':::Callout{tone="danger"}\nText\n:::',
        ':::Step{title="Orphan"}\nText\n:::',
        '::::Tabs\n:::Tab{title="Only"}\nText\n:::\n::::',
        '::::Tabs\n:::Tab{title="Same"}\nText\n:::\n:::Tab{title="Same"}\nText\n:::\n::::',
        '::::Tabs\n:::Tab{title="One"}\n## Heading\n:::\n:::Tab{title="Two"}\nText\n:::\n::::',
      ],
      (body) => {
        return Effect.gen(function* () {
          const failure = yield* Effect.flip(
            parsePage("invalid-components.md", `---\ntitle: Invalid\n---\n${body}`),
          )
          assert.include(failure.message, "invalid-components.md")
        })
      },
    )
  })
})

it.effect("uses each heading occurrence for checked links, the TOC and nested Markdown", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-heading-occurrences-")
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Anchors"},base:"/manual/"}',
    )
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      [
        "---",
        "title: Install",
        "---",
        "## Ångström",
        "",
        ":::Callout",
        "## Ångström",
        ":::",
        "",
        "> ## Ångström",
        "",
        "## Content",
        "",
        "[Nested](#ångström-2)",
        "",
        "[Quoted](#ångström-3)",
      ].join("\n"),
    )
    const snapshot = yield* compileSite(root)
    const page = yield* windowFor(Option.getOrThrow(Array.head(snapshot.assets)).html)
    const ids = Array.map(
      Array.fromIterable(page.document.querySelectorAll("article h2")),
      (heading) => {
        return heading.id
      },
    )
    assert.deepEqual(ids, ["ångström", "ångström-2", "ångström-3", "content-2"])
    const links = Array.fromIterable(page.document.querySelectorAll('a[href*="#"]'))
    Array.forEach(links, (link) => {
      const fragment = decodeURIComponent(
        new URL(link.getAttribute("href") ?? "", "http://localhost/manual/").hash.slice(1),
      )
      assert.lengthOf(page.document.querySelectorAll(`[id="${fragment}"]`), 1)
    })
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "validates per-mount package metadata and recovers after a bad edit",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-package-metadata-")
      const docs = join(root, "docs")
      const alpha = join(root, "alpha")
      const beta = join(root, "beta")
      const alphaPage = join(alpha, "index.md")
      const betaPage = join(beta, "index.md")
      const effect = fileURLToPath(import.meta.resolve("effect"))
      const alphaSource = (title: string, value: string) => {
        return `---\n${title}\npackageMetadata: ${value}\n---\n\nAlpha guide\n`
      }

      yield* Effect.forEach([join(docs, "content"), alpha, beta], (folder) => {
        return fileSystem.makeDirectory(folder, { recursive: true })
      })
      yield* fileSystem.writeFileString(
        join(docs, "stato.config.ts"),
        `
      import { Schema } from ${JSON.stringify(effect)}
      export default {
        site: { title: "Package handbook" }, base: "/manual/",
        contentMounts: [
          { package: "@test/alpha", directory: "../alpha", route: "/alpha/",
            metadataSchema: Schema.Struct({ owner: Schema.Trim.check(Schema.isNonEmpty()) }) },
          { package: "@test/beta", directory: "../beta", route: "/beta/",
            metadataSchema: Schema.Struct({ revision: Schema.Int }) },
        ],
      }
    `,
      )
      yield* fileSystem.writeFileString(
        join(docs, "content/index.md"),
        "---\ntitle: Ordinary guide\n---\n",
      )
      yield* fileSystem.writeFileString(
        alphaPage,
        alphaSource("title: Alpha", '{"owner":"  Alpha team  "}'),
      )
      yield* fileSystem.writeFileString(
        betaPage,
        '---\ntitle: Beta\npackageMetadata: {"revision":2}\n---\n',
      )
      const snapshot = yield* compileSite(docs)

      assert.deepEqual(
        snapshot.index.documents.find(({ route }) => {
          return route === "/alpha/"
        })?.packageMetadata,
        { owner: "Alpha team" },
      )
      assert.deepEqual(
        snapshot.index.documents.find(({ route }) => {
          return route === "/beta/"
        })?.packageMetadata,
        { revision: 2 },
      )
      assert.isUndefined(
        snapshot.index.documents.find(({ route }) => {
          return route === "/"
        })?.packageMetadata,
      )
      assert.notInclude(
        snapshot.assets.find(({ fileName }) => {
          return fileName === "alpha/index.html"
        })?.html ?? "",
        "Alpha team",
      )
      assert.notInclude(
        snapshot.resources.find(({ fileName }) => {
          return fileName === "alpha/index.md"
        })?.content ?? "",
        "Alpha team",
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
      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const read = async () => {
        return (await fetch(`http://127.0.0.1:${address.port}/manual/alpha/`)).text()
      }
      yield* Effect.tryPromise(() => {
        return expect.poll(read, { timeout: 10000 }).toContain("Alpha guide")
      })
      yield* fileSystem.writeFileString(alphaPage, alphaSource("title: Alpha", '{"owner":7}'))
      yield* Effect.tryPromise(() => {
        return expect.poll(read, { timeout: 10000 }).toContain("new ErrorOverlay")
      })
      const wrongType = yield* Effect.flip(compileSite(docs))

      assert.include(wrongType.message, alphaPage)
      assert.include(wrongType.message, "@test/alpha")
      assert.include(wrongType.message, "packageMetadata")
      assert.include(wrongType.message, "owner")
      yield* fileSystem.writeFileString(
        alphaPage,
        alphaSource("title: Alpha", '{"owner":"Alpha team","revision":2}'),
      )
      assert.include((yield* Effect.flip(compileSite(docs))).message, "revision")
      yield* fileSystem.writeFileString(
        alphaPage,
        alphaSource("titel: Alpha", '{"owner":"Alpha team"}'),
      )
      assert.include((yield* Effect.flip(compileSite(docs))).message, "titel")
      yield* fileSystem.writeFileString(alphaPage, "---\ntitle: Alpha\n---\n")
      assert.include((yield* Effect.flip(compileSite(docs))).message, "owner")
      yield* fileSystem.writeFileString(
        alphaPage,
        alphaSource("title: Recovered Alpha", '{"owner":"New team"}'),
      )
      yield* Effect.tryPromise(() => {
        return expect.poll(read, { timeout: 10000 }).toContain("Recovered Alpha")
      })
      const recovered = yield* compileSite(docs)

      assert.deepEqual(
        recovered.index.documents.find(({ route }) => {
          return route === "/alpha/"
        })?.packageMetadata,
        { owner: "New team" },
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect("publishes accessible code changes and copies the revised source", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-code-annotations-")
    const guide = join(root, "content/index.md")
    const markdown = [
      "---",
      "title: Code changes",
      "---",
      '```ts source="example.ts" region="example" lines="1:-,2:+,3:!"',
      "```",
    ].join("\n")

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(guide, markdown)
    yield* fileSystem.writeFileString(
      join(root, "example.ts"),
      "// #region example\n  old()\n  replacement()\n  emphasized()\n// #endregion example\n",
    )
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Changes", url:"https://example.test"},search:false}',
    )

    const snapshot = yield* compileSite(root)
    const window = yield* windowFor(Option.getOrThrow(Array.head(snapshot.assets)).html)
    const { document } = window

    assert.equal(
      document.querySelector("[data-stato-copy]")?.getAttribute("data-stato-copy"),
      "  replacement()\n  emphasized()\n",
    )
    assert.equal(document.querySelector("pre")?.getAttribute("tabindex"), "0")
    assert.equal(document.querySelector("pre")?.getAttribute("data-source-start-line"), "2")
    assert.equal(document.querySelector('[aria-label="Removed"]')?.textContent, "- ")
    assert.equal(document.querySelector('[aria-label="Added"]')?.textContent, "+ ")
    assert.equal(document.querySelector('[aria-label="Emphasized"]')?.textContent, "! ")
    const published = Array.findFirst(snapshot.resources, (entry) => {
      return entry.fileName === "index.md"
    })
    assert.include(
      Option.getOrThrow(published).content,
      "```diff\n-   old()\n+   replacement()\n!   emphasized()",
    )

    yield* fileSystem.writeFileString(guide, markdown.replace("3:!", "4:!"))
    assert.include(
      (yield* Effect.flip(compileSite(root))).message,
      'Code fence 1: Invalid code line annotation "4:!"',
    )
  }).pipe(Effect.provide(testLayer))
})

it.effect("publishes the same file tree order in nested Markdown lists", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-file-tree-")
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      [
        "---",
        "title: Setup",
        "---",
        '::::FileTree{label="Starter layout"}',
        ':::TreeDirectory{name="content"}',
        '::TreeFile{name="Quick start.md"}',
        ":::",
        '::TreeFile{name="stato.config.ts"}',
        "::::",
      ].join("\n"),
    )
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Setup",url:"https://example.test"},search:false,enhanceContent:false}',
    )

    const snapshot = yield* compileSite(root)
    const published = Array.findFirst(snapshot.resources, (entry) => {
      return entry.fileName === "index.md"
    })

    assert.include(Option.getOrThrow(published).content, "**Starter layout**")
    assert.match(
      Option.getOrThrow(published).content,
      /[-*] `content\/`\n+ +[-*] `Quick start\.md`\n+[-*] `stato\.config\.ts`/u,
    )
  }).pipe(Effect.provide(testLayer))
})
