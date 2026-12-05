import {
  type Document,
  type DocumentIndex,
  homePageFor,
  linkedFromFor,
  pageNavigationFor,
} from "@stato/core"
import { DocumentPage } from "@stato/ui"
import { Effect, Option } from "effect"
import { HtmlServer } from "effect/ui/html"
import { contentClientPlaceholder } from "./ContentClient.js"
import { ContentError, type Page } from "./content.js"
import { canonicalUrl, escapeMarkup } from "./Metadata.js"
import { themeScript } from "./ThemeResource.js"

export type RenderablePage = Pick<Page, "document" | "body">

export const renderPage = Effect.fn("stato.renderPage")(function* (
  page: RenderablePage,
  context: {
    readonly document: Document
    readonly index: DocumentIndex
    readonly siteTitle: string
    readonly origin?: string
    readonly enhanceContent?: boolean
    readonly search?: boolean
    readonly themePicker?: boolean
    readonly base: string
  },
) {
  const rendered = yield* HtmlServer.renderToHtml(
    DocumentPage,
    {
      document: context.document,
      body: page.body,
      siteTitle: context.siteTitle,
      home: homePageFor(context.index).pipe(
        Option.map((page) => {
          return `${context.base}${page.route.slice(1)}`
        }),
        Option.getOrElse(() => {
          return context.base
        }),
      ),
      base: context.base,
      sidebar: context.index.navigation,
      search: context.search ?? false,
      themePicker: context.themePicker ?? false,
      navigation: pageNavigationFor(context.index, context.document.route),
      linkedFrom: linkedFromFor(context.index, context.document.route),
    },
    { static: true },
  )

  if (rendered.failures.length) {
    return yield* new ContentError({
      source: page.document.source,
      detail: "Effect UI could not render this page.",
    })
  }

  const description = context.document.metadata.description

  const descriptionMarkup =
    description === undefined
      ? ""
      : `<meta name="description" content="${escapeMarkup(description)}">`

  const canonical =
    context.origin === undefined || context.document.metadata.draft
      ? ""
      : `<link rel="canonical" href="${escapeMarkup(canonicalUrl(context.origin, context.base, context.document.route))}">`

  const robots = context.document.metadata.draft ? '<meta name="robots" content="noindex">' : ""

  const enhancement =
    context.enhanceContent &&
    (rendered.html.includes(' data-stato-copy="') ||
      rendered.html.includes(' data-stato-tabs="') ||
      rendered.html.includes(' data-stato-explorer="') ||
      rendered.html.includes(' data-stato-http-api="'))
      ? `<script type="module" src="${contentClientPlaceholder}"></script>`
      : ""

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">${rendered.head}${descriptionMarkup}${canonical}${robots}${themeScript(context.base, context.themePicker ?? false)}<link rel="stylesheet" href="${context.base}stato.css"></head><body>${rendered.html}${enhancement}</body></html>`
})
