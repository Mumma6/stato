import {
  type DeclarationUses,
  type Document,
  type DocumentIndex,
  type EditionOptions,
  guideIdentity,
  homePageFor,
  linkedFromFor,
  makePageNavigator,
  navigationSectionFor,
  type ReaderMessages,
  type SiteIdentity,
} from "@stato/core"
import { DocumentPage } from "@stato/ui"
import { Effect, Option } from "effect"
import { HtmlServer } from "effect/ui/html"
import { contentClientPlaceholder } from "./ContentClient.js"
import { ContentError, type Page } from "./content.js"
import type { LanguageAlternate } from "./EditionAlternates.js"
import { editionPageLink } from "./EditionPageLink.js"
import { canonicalUrl, documentLanguage, escapeMarkup, socialPreviewFor } from "./Metadata.js"
import { navigationDirectory, prepareSidebars } from "./SidebarProjection.js"
import { themeScript } from "./ThemeResource.js"

export type RenderablePage = Pick<Page, "document" | "body">

interface SitePresentation {
  readonly siteTitle: string
  readonly languageAlternates?: Readonly<Record<string, ReadonlyArray<LanguageAlternate>>>
  readonly identity?: SiteIdentity
  readonly origin?: string
  readonly socialImage?: string
  readonly enhanceContent?: boolean
  readonly markdownOutput?: boolean
  readonly search?: boolean
  readonly themePicker?: boolean
  readonly base: string
  readonly edition?: EditionOptions
  readonly readerMessages?: ReaderMessages
}

export const prepareRendering = (index: DocumentIndex, settings: SitePresentation) => {
  const navigation = makePageNavigator(index)
  const sidebars = prepareSidebars(index)
  const home = Option.getOrUndefined(homePageFor(index))
  const shared = {
    ...settings,
    home: home ? `${settings.base}${home.route.slice(1)}` : settings.base,
    ...(index.sectionNavigation === undefined
      ? {}
      : {
          sections: index.sectionNavigation.sections.map(({ id, title, route }) => {
            return { id, title, route }
          }),
        }),
    shortcuts: index.shortcuts,
    search: settings.search ?? false,
    themePicker: settings.themePicker ?? false,
  }

  return {
    shared,
    hasNavigationDirectory: sidebars.hasDirectory,
    page: (
      document: Document,
      body: Page["body"],
      hasAliases = false,
      markdown = settings.markdownOutput,
      declarationUses?: DeclarationUses,
    ) => {
      const section = navigationSectionFor(index, document.route)
      const { sidebar, bounded } = sidebars.forPage(document.route, section?.id)

      return {
        document,
        sidebar,
        ...(bounded ? { navigationDirectoryHref: `${settings.base}${navigationDirectory}/` } : {}),
        ...(section === undefined ? {} : { activeSection: section.id }),
        body,
        hasAliases,
        ...(!document.metadata.draft && markdown
          ? { markdownHref: `${settings.base}${document.route.slice(1)}index.md` }
          : {}),
        navigation: navigation(document.route),
        ...(settings.edition === undefined || document.metadata.draft
          ? {}
          : { editionHref: editionPageLink(settings.edition, document) }),
        ...(declarationUses === undefined ? {} : { declarationUses }),
        linkedFrom: linkedFromFor(index, document.route),
      }
    },
  }
}

type Prepared = ReturnType<typeof prepareRendering>

export const renderPreparedPage = Effect.fn("stato.renderPreparedPage")(function* (
  page: ReturnType<Prepared["page"]>,
  context: Prepared["shared"],
) {
  const rendered = yield* HtmlServer.renderToHtml(
    DocumentPage,
    { ...context, ...page },
    { static: true },
  )

  if (rendered.failures.length) {
    return yield* new ContentError({
      source: page.document.source,
      detail: "Effect UI could not render this page.",
    })
  }

  const description = page.document.metadata.description

  const descriptionMarkup =
    description === undefined
      ? ""
      : `<meta name="description" content="${escapeMarkup(description)}">`

  const canonicalHref = context.origin
    ? canonicalUrl(context.origin, context.base, page.document.route)
    : page.hasAliases
      ? `${context.base}${page.document.route.slice(1)}`
      : undefined
  const canonical =
    canonicalHref && !page.document.metadata.draft
      ? `<link rel="canonical" href="${escapeMarkup(canonicalHref)}">`
      : ""

  const social =
    context.origin === undefined || page.document.metadata.draft
      ? ""
      : socialPreviewFor(page.document, context.origin, context.base, context.socialImage)

  const alternate = page.markdownHref
    ? `<link rel="alternate" type="text/markdown" href="${escapeMarkup(page.markdownHref)}">`
    : ""

  const identity = guideIdentity(page.document)
  const equivalents =
    page.document.metadata.draft || identity === undefined
      ? []
      : (context.languageAlternates?.[identity] ?? [])
  const languages =
    equivalents.length < 2
      ? ""
      : equivalents
          .map(({ locale, href }) => {
            return `<link rel="alternate" hreflang="${escapeMarkup(locale)}" href="${escapeMarkup(href)}">`
          })
          .join("")

  const robots = page.document.metadata.draft ? '<meta name="robots" content="noindex">' : ""

  const enhancement =
    context.enhanceContent &&
    (page.markdownHref !== undefined ||
      context.search ||
      rendered.html.includes(' data-stato-copy="') ||
      rendered.html.includes(' data-stato-tabs="') ||
      rendered.html.includes(' data-stato-explorer="') ||
      rendered.html.includes(' data-stato-http-api="'))
      ? `<script type="module" src="${contentClientPlaceholder}"></script>`
      : ""

  return `<!doctype html><html ${documentLanguage(context.edition?.locale ?? context.readerMessages?.locale)}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark">${rendered.head}${descriptionMarkup}${canonical}${social}${alternate}${languages}${robots}${themeScript(context.base, context.themePicker ?? false)}<link rel="stylesheet" href="${context.base}stato.css"></head><body>${rendered.html}${enhancement}</body></html>`
})

export const renderPage = (
  page: RenderablePage,
  context: SitePresentation & {
    readonly document: Document
    readonly index: DocumentIndex
  },
) => {
  const { document, index, ...settings } = context
  const prepared = prepareRendering(index, settings)

  return renderPreparedPage(prepared.page(document, page.body), prepared.shared)
}
