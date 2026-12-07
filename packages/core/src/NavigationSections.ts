import { Array, HashMap, HashSet, Option, Schema } from "effect"
import type { DocumentIndex } from "./DocumentIndex.js"
import { type NavigationNode, navigationPlacements } from "./Navigation.js"
import { navigationDiagnostic } from "./NavigationPlans.js"

export const NavigationSectionSelection = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/u)),
  title: Schema.Trim.check(Schema.isNonEmpty()),
  root: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)+$/u)),
})

export type NavigationSectionSelection = typeof NavigationSectionSelection.Type

export const NavigationSectionLink = Schema.Struct({
  id: NavigationSectionSelection.fields.id,
  title: NavigationSectionSelection.fields.title,
  route: Schema.String,
})

export type NavigationSectionLink = typeof NavigationSectionLink.Type

export interface NavigationSection extends NavigationSectionLink {
  readonly tree: NavigationNode
}

export const resolveNavigationSections = (
  navigation: ReadonlyArray<NavigationNode>,
  selections: ReadonlyArray<NavigationSectionSelection>,
  source: string,
) => {
  const resolved = Array.map(selections, (selection, position) => {
    const field = `navigationSections[${position}]`
    const previous = selections.slice(0, position)
    const tree = navigation.find(({ directory, route }) => {
      return (directory ?? route) === selection.root
    })

    if (
      previous.some(({ id }) => {
        return id === selection.id
      })
    ) {
      return {
        diagnostic: navigationDiagnostic(
          source,
          `${field}.id`,
          selection.id,
          "Duplicate navigation section ID.",
        ),
      }
    }

    if (
      previous.some(({ root }) => {
        return root === selection.root
      })
    ) {
      return {
        diagnostic: navigationDiagnostic(
          source,
          `${field}.root`,
          selection.root,
          "A navigation tree can belong to only one section.",
        ),
      }
    }

    if (tree?.route === undefined) {
      return {
        diagnostic: navigationDiagnostic(
          source,
          `${field}.root`,
          selection.root,
          "Select a top-level navigation page or directory with a published landing page.",
        ),
      }
    }

    return { section: { id: selection.id, title: selection.title, route: tree.route, tree } }
  })
  const sections = Array.flatMap(resolved, ({ section }) => {
    return section === undefined ? [] : [section]
  })
  const sectionRoots = HashSet.fromIterable(
    Array.map(sections, ({ tree }) => {
      return tree
    }),
  )
  const owners = HashMap.fromIterable(
    Array.flatMap(sections, (section) => {
      return Array.flatMap(navigationPlacements([section.tree]), ({ route }) => {
        return route === undefined ? [] : [[route, section] as const]
      })
    }),
  )

  return {
    sections,
    owners,
    shared: Array.filter(navigation, (tree) => {
      return !HashSet.has(sectionRoots, tree)
    }),
    diagnostics: Array.flatMap(resolved, ({ diagnostic }) => {
      return diagnostic === undefined ? [] : [diagnostic]
    }),
  }
}

export const navigationSectionFor = (index: DocumentIndex, route: string) => {
  return index.sectionNavigation === undefined
    ? undefined
    : Option.getOrUndefined(HashMap.get(index.sectionNavigation.owners, route))
}
