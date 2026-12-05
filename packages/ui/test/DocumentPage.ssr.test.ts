// @vitest-environment happy-dom

import { assert, it } from "@effect/vitest"
import { Array, Effect } from "effect"
import { ssr } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { DocumentPage } from "../src/index.js"
import { loadDocumentFixture } from "./fixtures/document.js"

it.layer(TestHost.layer())("shared renderer compatibility", (it) => {
  it.effect("renders the documentation component and adopts it on hydration", () => {
    return Effect.gen(function* () {
      const props = yield* loadDocumentFixture()

      const { adopted, container, html } = yield* ssr(DocumentPage, props)

      assert.include(html, props.document.metadata.title)
      assert.include(adopted, "/DocumentPage")
      assert.strictEqual(container.querySelector("h1")?.textContent, props.document.metadata.title)
      assert.include(container.querySelector("pre code")?.textContent ?? "", "Hello, Stato")
    })
  })

  it.effect("keeps compact navigation and scrollable reading accessible in static HTML", () => {
    return Effect.gen(function* () {
      const props = yield* loadDocumentFixture()
      const { container } = yield* ssr(DocumentPage, props)
      const compact = container.querySelector("details.stato-toc-inline")

      assert.strictEqual(compact?.querySelector("summary")?.textContent, "On this page")
      assert.isFalse(compact?.hasAttribute("open"))
      const targets = (selector: string) => {
        return Array.map(Array.fromIterable(container.querySelectorAll(selector)), (link) => {
          return link.getAttribute("href")
        })
      }

      assert.deepEqual(targets(".stato-toc-inline a"), targets("#toc a"))
      assert.include(
        container.querySelector('.stato-table-scroll[role="region"][tabindex="0"]')?.textContent ??
          "",
        "typescriptReferences",
      )
      assert.strictEqual(container.querySelector(".stato-table-scroll th")?.textContent, "Option")
      assert.strictEqual(
        container.querySelector('pre[tabindex="0"]')?.getAttribute("aria-label"),
        "ts code example",
      )
    })
  })
})
