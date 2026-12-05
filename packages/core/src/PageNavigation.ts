import { Array, HashMap, Option, Schema } from "effect"
import type { DocumentIndex } from "./DocumentIndex.js"

export class PageLink extends Schema.Class<PageLink>("PageLink")({
  title: Schema.String,
  route: Schema.String,
}) {}

export class Breadcrumb extends Schema.Class<Breadcrumb>("Breadcrumb")({
  title: Schema.String,
  route: Schema.optionalKey(Schema.String),
}) {}

export class PageNavigation extends Schema.Class<PageNavigation>("PageNavigation")({
  breadcrumbs: Schema.Array(Breadcrumb),
  previous: Schema.optionalKey(PageLink),
  next: Schema.optionalKey(PageLink),
}) {}

/** Reading order follows the index's published navigation, including generated pages. */
export const pageNavigationFor = (index: DocumentIndex, route: string): PageNavigation => {
  if (!HashMap.has(index.byRoute, route)) {
    return new PageNavigation({ breadcrumbs: [] })
  }

  const pages = Array.flatMap(index.navigation, (entry) => {
    return entry.route === undefined
      ? []
      : [new PageLink({ title: entry.title, route: entry.route })]
  })

  const position = Option.getOrUndefined(
    Array.findFirstIndex(pages, (page) => {
      return page.route === route
    }),
  )

  const segments = Array.filter(route.split("/"), Boolean)

  const ancestors = Array.map(segments, (segment, index) => {
    return { segment, route: `/${Array.join(Array.take(segments, index + 1), "/")}/` }
  })

  const home = Option.getOrUndefined(HashMap.get(index.byRoute, "/"))

  const homeTitle =
    home?.metadata.layout === "landing"
      ? (Option.getOrUndefined(
          Array.findFirst(pages, (page) => {
            return page.route === "/"
          }),
        )?.title ?? home.metadata.title)
      : home?.metadata.title

  const homeBreadcrumb =
    homeTitle === undefined || route === "/"
      ? []
      : [new Breadcrumb({ title: homeTitle, route: "/" })]

  const breadcrumbs = [
    ...homeBreadcrumb,
    ...Array.map(ancestors, (ancestor) => {
      const document = Option.getOrUndefined(HashMap.get(index.byRoute, ancestor.route))

      return new Breadcrumb({
        title:
          document?.metadata.title ??
          Option.getOrUndefined(
            Array.findFirst(index.navigation, (entry) => {
              return entry.directory === ancestor.route
            }),
          )?.title ??
          ancestor.segment.replace(/[-_]/g, " "),
        ...(document === undefined ? {} : { route: ancestor.route }),
      })
    }),
  ]

  const selected = Option.getOrUndefined(
    Array.findFirst(index.navigation, (entry) => {
      return entry.route === route
    }),
  )
  const current = Option.getOrUndefined(HashMap.get(index.byRoute, route))
  const groupedBreadcrumbs =
    selected?.group !== undefined && route !== "/" && current !== undefined
      ? [
          ...homeBreadcrumb,
          new Breadcrumb({ title: selected.group }),
          new Breadcrumb({ title: current.metadata.title, route }),
        ]
      : breadcrumbs
  const previous = position === undefined ? undefined : pages[position - 1]

  const next = position === undefined ? undefined : pages[position + 1]

  return new PageNavigation({
    breadcrumbs: groupedBreadcrumbs,
    ...(previous === undefined ? {} : { previous }),
    ...(next === undefined ? {} : { next }),
  })
}
