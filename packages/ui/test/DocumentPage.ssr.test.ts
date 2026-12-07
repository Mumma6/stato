// @vitest-environment happy-dom

import { assert, it } from "@effect/vitest"
import { decodeConfig } from "@stato/core"
import { Array, Effect } from "effect"
import { Router } from "effect/ui"
import { ssr } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { DocumentPage, NotFoundPage, SearchPage, SearchRoute } from "../src/index.js"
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

it.layer(TestHost.layer())("configured reader messages", (it) => {
  it.effect(
    "localizes shell landmarks, search counts and 404 recovery without changing anchors",
    () => {
      return Effect.gen(function* () {
        const loaded = yield* decodeConfig({
          site: { title: "Läsning" },
          readerMessages: {
            locale: "sv",
            shell: {
              skipToContent: "Hoppa till innehållet",
              siteHome: "Startsida för {site}",
              search: "Sök",
              searchDocumentation: "Sök i dokumentationen",
            },
            navigation: { browse: "Bläddra i dokumentationen", pages: "Dokumentationssidor" },
            search: {
              label: "Sök sidor",
              noResults: "Inga matchande sidor.",
              results: { zero: "{count} träffar", one: "{count} träff", other: "{count} träffar" },
            },
            notFound: {
              title: "Sidan saknas",
              heading: "Sidan gick inte att hitta.",
              back: "Tillbaka till dokumentationen",
            },
          },
        })
        const readerMessages = loaded.readerMessages
        if (readerMessages === undefined) {
          return yield* Effect.die("Missing decoded messages")
        }

        const props = yield* loadDocumentFixture()
        const { container } = yield* ssr(DocumentPage, { ...props, readerMessages, search: true })
        const skip = container.querySelector("a.stato-skip")
        const search = container.querySelector('a[aria-label="Sök i dokumentationen"]')
        assert.strictEqual(skip?.textContent, "Hoppa till innehållet")
        assert.strictEqual(skip?.getAttribute("href"), "#content")
        assert.strictEqual(search?.textContent, "Sök")
        assert.isNotNull(container.querySelector('nav[aria-label="Dokumentationssidor"]'))
        assert.strictEqual(
          container.querySelector(".stato-sidebar-toggle summary")?.textContent,
          "Bläddra i dokumentationen",
        )
        assert.strictEqual(
          container.querySelector("[id=toc]")?.getAttribute("aria-label"),
          "On this page",
        )
        assert.isNotNull(container.querySelector("main#content"))
        assert.strictEqual(
          container.querySelector("h1#top")?.textContent,
          props.document.metadata.title,
        )

        const missing = yield* ssr(NotFoundPage, {
          siteTitle: "Läsning",
          home: "/manual/",
          base: "/manual/",
          search: true,
          readerMessages,
        })
        assert.strictEqual(
          missing.container.querySelector("h1")?.textContent,
          "Sidan gick inte att hitta.",
        )
        assert.strictEqual(
          missing.container.querySelector('main a[href="/manual/"]')?.textContent,
          "Tillbaka till dokumentationen",
        )

        yield* Effect.forEach(
          [
            ["zzzxqqq", "0 träffar"],
            ["schema", "1 träff"],
            ["documentation", "2 träffar"],
          ] as const,
          ([query, status]) => {
            return Effect.gen(function* () {
              const searchPage = yield* ssr(
                SearchPage,
                {
                  siteTitle: "Läsning",
                  home: "/manual/",
                  base: "/manual/",
                  readerMessages,
                  route: yield* Router.currentRoute(SearchRoute),
                  entries: [
                    {
                      id: "schema",
                      title: "Schema documentation",
                      url: "/manual/schema/",
                      description: "Schema",
                      text: "Fields",
                      headings: [],
                    },
                    {
                      id: "guide",
                      title: "Guide documentation",
                      url: "/manual/guide/",
                      description: "Guide",
                      text: "Content",
                      headings: [],
                    },
                  ],
                },
                { static: true },
              )
              assert.strictEqual(
                searchPage.container.querySelector('label[for="documentation-query"]')?.textContent,
                "Sök sidor",
              )
              assert.strictEqual(
                searchPage.container.querySelector('[role="status"]')?.textContent,
                status,
              )
              if (query === "zzzxqqq") {
                assert.include(searchPage.html, "Inga matchande sidor.")
              }
            }).pipe(
              Effect.provide(
                Router.memory({
                  routes: SearchRoute,
                  url: `/search?q=${encodeURIComponent(query)}`,
                }),
              ),
            )
          },
          { discard: true },
        )

        const invalid = yield* Effect.flip(
          decodeConfig({
            site: { title: "Invalid" },
            readerMessages: {
              locale: "sv",
              search: { results: { one: "{query} träff", other: "{count} träffar" } },
            },
          }),
        )
        assert.include(invalid.message, "{count}")
        const unknown = yield* Effect.flip(
          decodeConfig({
            site: { title: "Invalid" },
            readerMessages: { locale: "sv", shell: { skipLabel: "Hoppa" } },
          }),
        )
        assert.include(unknown.message, "skipLabel")
      }).pipe(Effect.provide(Router.memory({ routes: SearchRoute, url: "/search/" })))
    },
  )
})
