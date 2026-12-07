import type { DocumentIndex, NavigationNode } from "@stato/core"

export const navigationDirectory = "_stato-nav"

const fullSidebarLimit = 96
const nearbyCount = 12

type Trail = ReadonlyArray<number>

const prepareProjection = (tree: ReadonlyArray<NavigationNode>) => {
  const trails = new Map<string, Trail>()
  let size = 0

  const visit = (nodes: ReadonlyArray<NavigationNode>, ancestors: Trail) => {
    for (const [position, node] of nodes.entries()) {
      size += 1
      const trail = [...ancestors, position]

      if (node.route !== undefined) {
        trails.set(node.route, trail)
      }

      visit(node.children, trail)
    }
  }

  visit(tree, [])

  const bound = (
    nodes: ReadonlyArray<NavigationNode>,
    trail: Trail,
  ): ReadonlyArray<NavigationNode> => {
    const active = trail[0]
    const start =
      active === undefined
        ? 0
        : Math.max(0, Math.min(active - Math.floor(nearbyCount / 2), nodes.length - nearbyCount))

    return nodes.slice(start, start + nearbyCount).flatMap((node, offset) => {
      if (start + offset === active) {
        return [{ ...node, children: bound(node.children, trail.slice(1)) }]
      }

      return node.route === undefined ? [] : [{ ...node, children: [] }]
    })
  }

  return {
    bounded: size > fullSidebarLimit,
    sidebar: (route: string) => {
      return size > fullSidebarLimit ? bound(tree, trails.get(route) ?? []) : tree
    },
  }
}

export const prepareSidebars = (index: DocumentIndex) => {
  const shared = prepareProjection(index.sectionNavigation?.shared ?? index.navigation)
  const sections = new Map(
    index.sectionNavigation?.sections.map(({ id, tree }) => {
      return [id, prepareProjection([tree])] as const
    }),
  )

  return {
    hasDirectory:
      shared.bounded ||
      [...sections.values()].some(({ bounded }) => {
        return bounded
      }),
    forPage: (route: string, section?: string) => {
      const projection = (section === undefined ? undefined : sections.get(section)) ?? shared

      return {
        sidebar: projection.sidebar(route),
        bounded: projection.bounded,
      }
    },
  }
}
