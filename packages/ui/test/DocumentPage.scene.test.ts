import { it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { DocumentPage } from "../src/index.js"
import { loadDocumentFixture } from "./fixtures/document.js"

it.effect(
  "previews the shared documentation component with readable content and navigation",
  () => {
    return Effect.gen(function* () {
      const props = yield* loadDocumentFixture()

      const scene = yield* HtmlScene.make(DocumentPage, props)

      scene
        .expect(HtmlLocator.role("heading", { name: props.document.metadata.title }))
        .toExist()
        .expect(HtmlLocator.role("heading", { name: "Start with a useful idea" }))
        .toExist()
        .expect(Locator.and(Locator.tag("code"), Locator.text('const greeting = "Hello, Stato"')))
        .toHaveText('const greeting = "Hello, Stato"')
        .expect(HtmlLocator.role("link", { name: "Link to section: Start with a useful idea" }))
        .toHaveAttribute("href", "#start-with-a-useful-idea")
        .expect(
          HtmlLocator.role("link", { name: `Link to section: ${props.document.metadata.title}` }),
        )
        .toHaveAttribute("href", "#top")
        .expect(HtmlLocator.role("link", { name: "Stato home" }))
        .toHaveAttribute("href", "/")
        .expect(HtmlLocator.role("link", { name: "Skip to content" }))
        .toHaveAttribute("href", "#content")
    })
  },
)
