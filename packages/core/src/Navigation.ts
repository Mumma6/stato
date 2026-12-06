import { Array, Schema } from "effect"

export interface NavigationNode {
  readonly title: string
  readonly route?: string
  readonly directory?: string
  readonly collapsed?: boolean
  readonly children: ReadonlyArray<NavigationNode>
}

export const NavigationNode: Schema.Codec<NavigationNode> = Schema.suspend(() => {
  return Schema.Struct({
    title: Schema.String,
    route: Schema.optionalKey(Schema.String),
    directory: Schema.optionalKey(Schema.String),
    collapsed: Schema.optionalKey(Schema.Boolean),
    children: Schema.Array(NavigationNode),
  })
})

interface NavigationPlacement extends NavigationNode {
  readonly ancestors: ReadonlyArray<NavigationNode>
}

export const navigationPlacements = (
  nodes: ReadonlyArray<NavigationNode>,
  ancestors: ReadonlyArray<NavigationNode> = [],
): ReadonlyArray<NavigationPlacement> => {
  return Array.flatMap(nodes, (node) => {
    return [{ ...node, ancestors }, ...navigationPlacements(node.children, [...ancestors, node])]
  })
}

export const navigationContains = (node: NavigationNode, route: string): boolean => {
  return (
    node.route === route ||
    Array.some(node.children, (child) => {
      return navigationContains(child, route)
    })
  )
}

export const parentRoute = (route: string): string => {
  return route.slice(0, route.lastIndexOf("/", route.length - 2) + 1)
}

export const routeAncestors = (route: string): ReadonlyArray<string> => {
  const segments = Array.filter(route.split("/"), Boolean)

  return Array.map(segments, (_, position) => {
    return `/${Array.join(Array.take(segments, position + 1), "/")}/`
  })
}
