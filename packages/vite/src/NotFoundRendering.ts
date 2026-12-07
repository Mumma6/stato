import {
  type DocumentIndex,
  homePageFor,
  type ReaderMessages,
  type SiteIdentity,
} from "@stato/core"
import { NotFoundPage } from "@stato/ui"
import { Effect, Option } from "effect"
import { HtmlServer } from "effect/ui/html"
import { ContentError } from "./content.js"
import { documentLanguage } from "./Metadata.js"
import { themeScript } from "./ThemeResource.js"

export const renderNotFoundPage = Effect.fn("stato.renderNotFoundPage")(function* (
  index: DocumentIndex,
  siteTitle: string,
  base: string,
  themePicker: boolean,
  search: boolean,
  identity?: SiteIdentity,
  readerMessages?: ReaderMessages,
  locale?: string,
) {
  const home = homePageFor(index).pipe(
    Option.map((page) => {
      return `${base}${page.route.slice(1)}`
    }),
    Option.getOrElse(() => {
      return base
    }),
  )

  const rendered = yield* HtmlServer.renderToHtml(
    NotFoundPage,
    {
      siteTitle,
      base,
      search,
      home,
      themePicker,
      ...(identity ? { identity } : {}),
      ...(readerMessages === undefined ? {} : { readerMessages }),
    },
    { static: true },
  )

  if (rendered.failures.length > 0) {
    return yield* new ContentError({
      source: "404.html",
      detail: "Effect UI could not render the missing-page view.",
    })
  }

  return `<!doctype html><html ${documentLanguage(locale ?? readerMessages?.locale)}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">${rendered.head}<meta name="robots" content="noindex">${themeScript(base, themePicker)}<link rel="stylesheet" href="${base}stato.css"></head><body>${rendered.html}</body></html>`
})
