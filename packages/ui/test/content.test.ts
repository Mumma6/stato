// @vitest-environment happy-dom

import { assert, it } from "@effect/vitest"
import { Array, Effect, Layer, Ref, Schema } from "effect"
import { MarkdownParser } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene, ssr } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import {
  Clipboard,
  ClipboardFailure,
  ContentIslands,
  ContentPanel,
  ContentTabs,
  CopyCode,
  CopyCodeMessage,
  DocumentPage,
  MarkdownBody,
  markdownFacts,
  validateContentComponents,
  WriteClipboard,
} from "../src/index.js"
import { loadDocumentFixture } from "./fixtures/document.js"

it.effect(
  "copies the exact source through a replaceable service and reports typed failures",
  () => {
    return Effect.gen(function* () {
      const value = 'const greeting = "Hello"\n'
      const written = yield* Ref.make("")
      const clipboard = Layer.succeed(
        Clipboard,
        Clipboard.of({
          write: (value) => {
            return Ref.set(written, value)
          },
        }),
      )
      const result = yield* WriteClipboard.make({ value }).effect.pipe(
        Effect.provide(WriteClipboard.layer.pipe(Layer.provide(clipboard))),
      )

      assert.deepEqual(result, CopyCodeMessage.Copied())
      assert.strictEqual(yield* Ref.get(written), value)
      const failure = Layer.succeed(
        Clipboard,
        Clipboard.of({
          write: () => {
            return Effect.fail(new ClipboardFailure({ cause: "denied" }))
          },
        }),
      )
      assert.deepEqual(
        yield* WriteClipboard.make({ value }).effect.pipe(
          Effect.provide(WriteClipboard.layer.pipe(Layer.provide(failure))),
        ),
        CopyCodeMessage.FailedCopy(),
      )

      const scene = yield* HtmlScene.make(CopyCode, { value })
      scene
        .click(HtmlLocator.role("button", { name: "Copy code" }))
        .expectExact(WriteClipboard)
        .resolve(WriteClipboard, CopyCodeMessage.FailedCopy())
        .expect(HtmlLocator.role("status"))
        .toHaveText("Copy failed. Select and copy the code manually.")
    })
  },
)

it.effect("uses native tabs to change panels and selected state through named controls", () => {
  return Effect.gen(function* () {
    const panel = (title: string, text: string) => {
      return new ContentPanel({
        title,
        body: MarkdownParser.parseMarkdown(
          [text, "", "```sh", text, "```", "", "```sh", "second block", "```"].join("\n"),
          { islands: {} },
        ),
        document: {
          id: title,
          source: title,
          route: "/",
          metadata: { title },
          headings: [],
          links: [],
          text,
        },
      })
    }
    const play = yield* HtmlPlay.make(ContentTabs, {
      label: "Installation",
      panels: [panel("pnpm", "pnpm instructions"), panel("npm", "npm instructions")],
      highlights: [],
    })

    yield* play
      .expect(HtmlLocator.role("tab", { name: "pnpm" }))
      .toHaveAttribute("aria-selected", "true")
    yield* play.click(HtmlLocator.role("tab", { name: "npm" }))
    yield* play
      .expect(HtmlLocator.role("tab", { name: "npm" }))
      .toHaveAttribute("aria-selected", "true")
    yield* play.keydown(HtmlLocator.role("tab", { name: "npm" }), "Home")
    yield* play
      .expect(HtmlLocator.role("tab", { name: "pnpm" }))
      .toHaveAttribute("aria-selected", "true")
  }).pipe(Effect.provide(TestHost.layer()))
})

it.layer(TestHost.layer())("static file tree", (it) => {
  it.effect("renders named nested lists and reports invalid children with the source", () => {
    return Effect.gen(function* () {
      const fixture = yield* loadDocumentFixture()
      const tree = [
        '::::FileTree{label="Starter layout"}',
        ':::TreeDirectory{name="content"}',
        '::TreeFile{name="Quick start.md"}',
        ":::",
        '::TreeFile{name="stato.config.ts"}',
        "::::",
      ].join("\n")
      const document = MarkdownParser.parseMarkdown(tree, { islands: ContentIslands })

      yield* validateContentComponents("guide.md", document)
      const { container } = yield* ssr(DocumentPage, {
        ...fixture,
        document: { ...fixture.document, headings: [] },
        body: new MarkdownBody({ document }),
      })
      const root = container.querySelector('ul[aria-label="Starter layout"]')
      const names = Array.map(Array.fromIterable(root?.querySelectorAll("code") ?? []), (code) => {
        return code.textContent
      })

      assert.deepEqual(names, ["content/", "Quick start.md", "stato.config.ts"])
      assert.equal(
        root?.querySelector('ul[aria-label="content"] li code')?.textContent,
        "Quick start.md",
      )
      assert.equal(root?.querySelector("button, [role=tree], script"), null)

      const invalid = MarkdownParser.parseMarkdown(
        tree.replace('::TreeFile{name="Quick start.md"}', "Plain prose"),
        { islands: ContentIslands },
      )
      const failure = yield* Effect.flip(validateContentComponents("guide.md", invalid))

      assert.include(failure.message, "guide.md: TreeDirectory accepts only")
    })
  })
})

it("preserves nested inline island labels and links in portable Markdown facts", () => {
  const document = MarkdownParser.parseMarkdown(
    "Read :Label[[the guide](/guide)] before continuing.",
    { inlineIslands: { Label: Schema.Struct({}) } },
  )
  const facts = markdownFacts(document)

  assert.equal(facts.text, "Read the guide before continuing.")
  assert.deepEqual(facts.links, [{ target: "/guide", image: false }])
})
