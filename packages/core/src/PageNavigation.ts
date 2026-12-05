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
export const makePageNavigator = (index: DocumentIndex) => {
  const pages = Array.flatMap(index.navigation, (entry) => {
    return entry.route === undefined
      ? []
      : [new PageLink({ title: entry.title, route: entry.route })]
  })

  const positions = HashMap.fromIterable(
    Array.map(pages, (page, position) => {
      return [page.route, position] as const
    }),
  )
  const byRoute = HashMap.fromIterable(
    Array.flatMap(index.navigation, (entry) => {
      return entry.route === undefined ? [] : [[entry.route, entry] as const]
    }),
  )
  const directories = HashMap.fromIterable(
    Array.flatMap(index.navigation, (entry) => {
      return entry.directory === undefined ? [] : [[entry.directory, entry.title] as const]
    }),
  )

  const home = Option.getOrUndefined(HashMap.get(index.byRoute, "/"))

  const homeTitle =
    home?.metadata.layout === "landing"
      ? (Option.getOrUndefined(HashMap.get(byRoute, "/"))?.title ?? home.metadata.title)
      : home?.metadata.title

  return (route: string): PageNavigation => {
    if (!HashMap.has(index.byRoute, route)) {
      return new PageNavigation({ breadcrumbs: [] })
    }

    const position = Option.getOrUndefined(HashMap.get(positions, route))
    const segments = Array.filter(route.split("/"), Boolean)

    const ancestors = Array.map(segments, (segment, index) => {
      return { segment, route: `/${Array.join(Array.take(segments, index + 1), "/")}/` }
    })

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
            Option.getOrUndefined(HashMap.get(directories, ancestor.route)) ??
            ancestor.segment.replace(/[-_]/g, " "),
          ...(document === undefined ? {} : { route: ancestor.route }),
        })
      }),
    ]

    const selected = Option.getOrUndefined(HashMap.get(byRoute, route))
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
}

export const pageNavigationFor = (index: DocumentIndex, route: string): PageNavigation => {
  return makePageNavigator(index)(route)
}
