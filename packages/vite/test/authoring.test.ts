import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { compileSite, parsePage } from "../src/index.js"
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
