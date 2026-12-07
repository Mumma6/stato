import { englishReaderMessages, type PageNavigation, type ReaderMessages } from "@stato/core"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

interface NavigationProperties {
  readonly navigation: PageNavigation
  readonly base: string
  readonly current: string
  readonly labels?: ReaderMessages["navigation"]
}

export const Breadcrumbs = <Message>(html: Html.H<Message>, properties: NavigationProperties) => {
  const labels = properties.labels ?? englishReaderMessages.navigation
  return (
    properties.navigation.breadcrumbs.length > 0 &&
    html.nav.attrs({ class: "stato-breadcrumbs", "aria-label": labels.breadcrumbs }).children(
      html.ol(
        Array.map(properties.navigation.breadcrumbs, (breadcrumb) => {
          return html.li(
            breadcrumb.route === undefined || breadcrumb.route === properties.current
              ? html.span
                  .attr(
                    "aria-current",
                    breadcrumb.route === properties.current ? "page" : undefined,
                  )
                  .children(breadcrumb.title)
              : html.a
                  .attr("href", `${properties.base}${breadcrumb.route.slice(1)}`)
                  .children(breadcrumb.title),
          )
        }),
      ),
    )
  )
}

export const Pagination = <Message>(html: Html.H<Message>, properties: NavigationProperties) => {
  const labels = properties.labels ?? englishReaderMessages.navigation
  const { previous, next } = properties.navigation

  if (previous === undefined && next === undefined) {
    return undefined
  }

  return html.nav
    .attrs({ class: "stato-pagination", "aria-label": labels.reading })
    .children(
      previous &&
        html.a
          .attrs({ href: `${properties.base}${previous.route.slice(1)}`, rel: "prev" })
          .children(html.span(labels.previous), html.strong(previous.title)),
      next &&
        html.a
          .attrs({ href: `${properties.base}${next.route.slice(1)}`, rel: "next" })
          .children(html.span(labels.next), html.strong(next.title)),
    )
}
