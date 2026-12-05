import { assert, it } from "@effect/vitest"
import { Effect, Layer, Ref } from "effect"
import { MarkdownParser } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import {
  Clipboard,
  ClipboardFailure,
  ContentPanel,
  ContentTabs,
  CopyCode,
  CopyCodeMessage,
  WriteClipboard,
} from "../src/index.js"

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
