import { type DocumentIndex, homePageFor, type SiteIdentity } from "@stato/core"
import { createSearchIndex } from "@stato/search"
import { SearchPage, SearchRoute } from "@stato/ui"
import { Effect, Option } from "effect"
import { Router } from "effect/ui"
import { HtmlServer } from "effect/ui/html"
import { ContentError } from "./content.js"
import { themeScript } from "./ThemeResource.js"

export const searchClientIdentifier = "virtual:stato-search"

export const searchClientPlaceholder = "__STATO_SEARCH_CLIENT__"

/** Only the search page hydrates; documentation pages retain script-free static output. */
export const renderSearchPage = Effect.fn("stato.renderSearchPage")(function* (
  index: DocumentIndex,
  siteTitle: string,
  base: string,
  themePicker: boolean,
  identity?: SiteIdentity,
) {
  const rendered = yield* HtmlServer.renderToHtml(
    SearchPage,
    {
      ...(identity ? { identity } : {}),
      entries: createSearchIndex(index, base),
      siteTitle,
      themePicker,
      home: homePageFor(index).pipe(
        Option.map((page) => {
          return `${base}${page.route.slice(1)}`
        }),
        Option.getOrElse(() => {
          return base
        }),
      ),
      base,
      route: SearchRoute.Search({}),
    },
    { includeProps: true, static: true },
  ).pipe(Effect.provide(Router.memory({ routes: SearchRoute, url: "/search/" })))

  if (rendered.failures.length > 0) {
    return yield* new ContentError({
      source: "search",
      detail: "Effect UI could not render search.",
    })
  }

  const title = siteTitle.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Search · ${title}</title><meta name="robots" content="noindex">${themeScript(base, themePicker)}<link rel="stylesheet" href="${base}stato.css"></head><body><noscript><p class="stato-search">Search filtering requires JavaScript. You can browse all pages below.</p></noscript><div id="stato-search">${rendered.html}</div><script type="application/json" id="stato-search-state">${HtmlServer.serializeState(rendered.state)}</script><script type="module" src="${searchClientPlaceholder}"></script></body></html>`
})
