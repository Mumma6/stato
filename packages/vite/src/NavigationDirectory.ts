import { englishReaderMessages, type NavigationNode, type ReaderMessages } from "@stato/core"
import { Sidebar } from "@stato/ui"
import { Effect } from "effect"
import { HtmlServer } from "effect/ui/html"
import { ContentError } from "./content.js"
import { documentLanguage, escapeMarkup } from "./Metadata.js"

export const renderNavigationDirectory = Effect.fn("stato.renderNavigationDirectory")(function* (
  navigation: ReadonlyArray<NavigationNode>,
  siteTitle: string,
  base: string,
  home: string,
  messages: ReaderMessages = englishReaderMessages,
  locale?: string,
) {
  const rendered = yield* HtmlServer.renderToHtml(
    Sidebar,
    {
      entries: navigation.map((node) => {
        return { ...node, collapsed: true }
      }),
      current: "",
      base,
      labels: messages.navigation,
    },
    { static: true },
  )

  if (rendered.failures.length > 0) {
    return yield* new ContentError({
      source: "navigation",
      detail: "Effect UI could not render the documentation directory.",
    })
  }

  const title = escapeMarkup(messages.navigation.pages)

  return `<!doctype html><html ${documentLanguage(locale ?? messages.locale)}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>${title} · ${escapeMarkup(siteTitle)}</title><link rel="stylesheet" href="${base}stato.css"></head><body><main class="stato-main stato-navigation-directory"><a href="${home}">${escapeMarkup(messages.shell.documentation)}</a><h1>${title}</h1>${rendered.html}</main></body></html>`
})
