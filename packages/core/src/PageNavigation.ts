import { Array, HashMap, Option, Schema } from "effect"
import type { DocumentIndex } from "./DocumentIndex.js"
import { type NavigationNode, navigationPlacements, routeAncestors } from "./Navigation.js"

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

/** Reading order and placed breadcrumbs follow the same tree as the sidebar. */
const scopedNavigator = (
  index: DocumentIndex,
  navigation: ReadonlyArray<NavigationNode>,
  includeSiteHome: boolean,
) => {
  const placements = navigationPlacements(navigation)
  const selected = Array.filter(placements, (entry) => {
    return entry.route !== undefined
  })
  const positions = HashMap.fromIterable(
    Array.flatMap(selected, (entry, position) => {
      return entry.route === undefined ? [] : [[entry.route, position] as const]
    }),
  )
  const linkAt = (position: number) => {
    const entry = selected[position]

    return entry?.route === undefined
      ? undefined
      : new PageLink({ title: entry.title, route: entry.route })
  }
  const directories = HashMap.fromIterable(
    Array.flatMap(placements, (entry) => {
      return entry.directory === undefined ? [] : [[entry.directory, entry.title] as const]
    }),
  )
  const home = Option.getOrUndefined(HashMap.get(index.byRoute, "/"))
  const homePosition = Option.getOrUndefined(HashMap.get(positions, "/"))
  const homeTitle =
    home?.metadata.layout === "landing" && homePosition !== undefined
      ? (selected[homePosition]?.title ?? home.metadata.title)
      : home?.metadata.title

  return (route: string): PageNavigation => {
    const document = Option.getOrUndefined(HashMap.get(index.byRoute, route))

    if (document === undefined) {
      return new PageNavigation({ breadcrumbs: [] })
    }

    const position = Option.getOrUndefined(HashMap.get(positions, route))
    const entry = position === undefined ? undefined : selected[position]
    const homeBreadcrumb =
      !includeSiteHome || homeTitle === undefined || route === "/"
        ? []
        : [new Breadcrumb({ title: homeTitle, route: "/" })]
    const hierarchy =
      entry !== undefined
        ? Array.map(entry.ancestors, (ancestor) => {
            return new Breadcrumb({
              title: ancestor.title,
              ...(ancestor.route === undefined ? {} : { route: ancestor.route }),
            })
          })
        : Array.map(Array.dropRight(routeAncestors(route), 1), (ancestor) => {
            const parent = Option.getOrUndefined(HashMap.get(index.byRoute, ancestor))
            const label = Option.getOrUndefined(HashMap.get(directories, ancestor))

            return new Breadcrumb({
              title:
                label ??
                parent?.metadata.title ??
                ancestor.slice(0, -1).split("/").at(-1)?.replace(/[-_]/g, " ") ??
                ancestor,
              ...(parent === undefined ? {} : { route: ancestor }),
            })
          })
    const previous = position === undefined ? undefined : linkAt(position - 1)
    const next = position === undefined ? undefined : linkAt(position + 1)

    return new PageNavigation({
      breadcrumbs:
        route === "/"
          ? []
          : [
              ...homeBreadcrumb,
              ...hierarchy,
              new Breadcrumb({ title: document.metadata.title, route }),
            ],
      ...(previous === undefined ? {} : { previous }),
      ...(next === undefined ? {} : { next }),
    })
  }
}

export const makePageNavigator = (index: DocumentIndex) => {
  const scoped = index.sectionNavigation
  const shared = scopedNavigator(index, scoped?.shared ?? index.navigation, true)

  if (scoped === undefined) {
    return shared
  }

  const navigators = HashMap.fromIterable(
    Array.map(scoped.sections, ({ id, tree }) => {
      return [id, scopedNavigator(index, [tree], false)] as const
    }),
  )

  return (route: string) => {
    const section = Option.getOrUndefined(HashMap.get(scoped.owners, route))
    const navigate =
      section === undefined
        ? shared
        : Option.getOrElse(HashMap.get(navigators, section.id), () => {
            return shared
          })

    return navigate(route)
  }
}

export const pageNavigationFor = (index: DocumentIndex, route: string): PageNavigation => {
  return makePageNavigator(index)(route)
}
