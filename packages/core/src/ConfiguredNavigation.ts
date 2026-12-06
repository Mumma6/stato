import { Array, HashMap, HashSet, Match, Option, Order, Record } from "effect"
import type { Document } from "./Document.js"
import type { Diagnostic } from "./DocumentIndex.js"
import type { IndexOptions } from "./IndexOptions.js"
import {
  type NavigationNode,
  navigationPlacements,
  parentRoute,
  routeAncestors,
} from "./Navigation.js"
import { isLegacyNavigation } from "./NavigationConfig.js"
import {
  navigationDiagnostic,
  type Placement,
  planFor,
  planNavigation,
  resolveNavigationPage,
} from "./NavigationPlans.js"

export const configuredNavigationFor = (
  published: ReadonlyArray<Document>,
  candidates: ReadonlyArray<Document>,
  options: IndexOptions,
) => {
  const titles = options.navigationTitles ?? {}
  const source = options.configurationSource ?? "stato.config.ts"
  const legacy = isLegacyNavigation(options.navigation) ? options.navigation : undefined
  const configuration = isLegacyNavigation(options.navigation) ? undefined : options.navigation
  const policy = configuration?.unlisted ?? (legacy === undefined ? "append" : "omit")
  const discover = configuration?.discover ?? legacy === undefined
  const metadata = HashMap.fromIterable(
    Array.map(options.directoryNavigation ?? [], (entry) => {
      return [entry.directory, entry] as const
    }),
  )
  const rootMetadata = Option.getOrUndefined(HashMap.get(metadata, "/"))
  const documentsByRoute = HashMap.fromIterable(
    Array.map(published, (document) => {
      return [document.route, document] as const
    }),
  )
  const paths = Array.dedupe(
    Array.flatMap(published, (document) => {
      return routeAncestors(document.route)
    }),
  )
  const directories = HashSet.fromIterable([
    ...Array.filter(Array.map(paths, parentRoute), (route) => {
      return route !== "/"
    }),
    ...Array.flatMap(published, (document) => {
      return /(?:^|\/)index\.md$/.test(document.mount?.sourcePath ?? document.source)
        ? [document.route]
        : []
    }),
    ...Array.filter(paths, (route) => {
      return HashMap.has(metadata, route)
    }),
  ])
  const childrenByRoute = Array.groupBy(paths, parentRoute)
  const rootItems =
    legacy === undefined
      ? configuration?.items
      : Array.map(legacy, ({ title, pages }) => {
          return { section: title, items: pages }
        })
  const scopes = [
    ...(rootItems === undefined
      ? []
      : [
          {
            route: "/",
            metadata: { ...rootMetadata?.metadata, items: rootItems },
            source,
            field: "navigation.",
            legacy: legacy !== undefined,
          },
        ]),
    ...Array.flatMap(options.directoryNavigation ?? [], (entry) => {
      return entry.directory === "/" && rootItems !== undefined
        ? []
        : [{ ...entry, route: entry.directory, field: "" }]
    }),
  ]
  const selectionContext = {
    candidates,
    published: HashSet.fromIterable(
      Array.map(published, (document) => {
        return document.id
      }),
    ),
    directories,
  }
  const scopesByRoute = HashMap.fromIterable(
    Array.map(scopes, (scope) => {
      return [scope.route, scope] as const
    }),
  )
  const selectedDirectories = (
    items: NonNullable<import("./NavigationConfig.js").DirectoryNavigation["items"]>,
  ): ReadonlyArray<string> => {
    return Array.flatMap(items, (item) => {
      if (typeof item === "string") {
        return []
      }

      return "directory" in item ? [item.directory] : selectedDirectories(item.items)
    })
  }
  const reachableScopes = (route: string, automatic: boolean): typeof scopes => {
    const current = Option.getOrUndefined(HashMap.get(scopesByRoute, route))
    const explicit = Array.map(selectedDirectories(current?.metadata.items ?? []), (name) => {
      return `${route}${name}/`
    })
    const discovered =
      automatic && (current?.metadata.items === undefined || policy === "append")
        ? (childrenByRoute[route] ?? [])
        : []
    const subdirectories = Array.filter(Array.dedupe([...explicit, ...discovered]), (child) => {
      return HashSet.has(directories, child)
    })

    return [
      ...(current === undefined ? [] : [current]),
      ...Array.flatMap(subdirectories, (child) => {
        return reachableScopes(child, true)
      }),
    ]
  }
  const plan = planNavigation(reachableScopes("/", discover), selectionContext)

  const page = (document: Document): NavigationNode => {
    return {
      title: titles[document.route] ?? document.metadata.title,
      route: document.route,
      children: [],
    }
  }

  const documentAt = (route: string) => {
    return Option.getOrUndefined(HashMap.get(documentsByRoute, route))
  }

  const metadataAt = (route: string) => {
    return Option.getOrUndefined(HashMap.get(metadata, route))?.metadata
  }

  const orderFor = (route: string) => {
    return (
      metadataAt(route)?.order ??
      planFor(plan.plans, route)?.index?.metadata.order ??
      documentAt(route)?.metadata.order ??
      Infinity
    )
  }

  const section = (route: string, automatic: boolean): NavigationNode | undefined => {
    const current = metadataAt(route)
    const selection = planFor(plan.plans, route)
    const children = entries(route, automatic)
    const defaultIndex = documentAt(route)
    const landing =
      selection?.index ??
      (current?.index !== false &&
      defaultIndex !== undefined &&
      !HashSet.has(plan.pages, defaultIndex.id)
        ? defaultIndex
        : undefined)
    const title =
      current?.title ??
      titles[route] ??
      landing?.metadata.title ??
      route.slice(0, -1).split("/").at(-1)?.replace(/[-_]/g, " ") ??
      "Pages"

    if (children.length === 0 && landing === undefined) {
      return undefined
    }

    return {
      title,
      directory: route,
      ...(landing === undefined ? {} : { route: landing.route }),
      ...(children.length === 0 ? {} : { collapsed: current?.collapsed ?? false }),
      children,
    }
  }

  const renderPlacement = (placement: Placement): ReadonlyArray<NavigationNode> => {
    return Match.value(placement).pipe(
      Match.tagsExhaustive({
        Page: ({ document }) => {
          return [page(document)]
        },
        Directory: ({ route }) => {
          const node = section(route, true)

          return node === undefined ? [] : [node]
        },
        Section: ({ title, collapsed, items }) => {
          const children = Array.flatMap(items, renderPlacement)

          return children.length === 0 ? [] : [{ title, collapsed, children }]
        },
      }),
    )
  }

  const entries = (route: string, automatic: boolean): ReadonlyArray<NavigationNode> => {
    const selection = planFor(plan.plans, route)
    const curated = Array.flatMap(selection?.items ?? [], renderPlacement)

    if (!automatic || (selection?.curated && policy !== "append")) {
      return curated
    }

    const remaining = Array.sort(
      childrenByRoute[route] ?? [],
      Order.make((left: string, right: string) => {
        return Order.Number(orderFor(left) - orderFor(right) || left.localeCompare(right, "en"), 0)
      }),
    )
    const discovered = Array.flatMap(remaining, (child) => {
      if (HashSet.has(directories, child)) {
        if (HashSet.has(plan.directories, child)) {
          return []
        }

        const node = section(child, true)

        return node === undefined ? [] : [node]
      }

      const document = documentAt(child)

      return document === undefined || HashSet.has(plan.pages, document.id) ? [] : [page(document)]
    })

    return [...curated, ...discovered]
  }

  const rootSelection = planFor(plan.plans, "/")
  const defaultHome = documentAt("/")
  const home =
    rootSelection?.index ??
    (discover &&
    (!rootSelection?.curated || policy === "append") &&
    rootMetadata?.metadata.index !== false &&
    defaultHome !== undefined &&
    !HashSet.has(plan.pages, defaultHome.id)
      ? defaultHome
      : undefined)
  const navigation = [...(home === undefined ? [] : [page(home)]), ...entries("/", discover)]
  const selectedRoutes = HashSet.fromIterable(
    Array.flatMap(navigationPlacements(navigation), (entry) => {
      return entry.route === undefined ? [] : [entry.route]
    }),
  )
  const diagnostics: ReadonlyArray<Diagnostic> = [
    ...plan.diagnostics,
    ...Array.flatMap(Record.keys(titles), (route) => {
      return HashMap.has(documentsByRoute, route) || HashSet.has(directories, route)
        ? []
        : [
            navigationDiagnostic(
              source,
              `navigationTitles[${JSON.stringify(route)}]`,
              route,
              "Navigation title must select a published page or directory.",
            ),
          ]
    }),
    ...(rootItems !== undefined && rootMetadata?.metadata.items !== undefined
      ? [
          navigationDiagnostic(
            rootMetadata.source,
            "items",
            "/",
            "Root navigation items are also set in the site configuration. Define them in one file.",
          ),
        ]
      : []),
    ...(policy !== "error"
      ? []
      : Array.flatMap(published, (document) => {
          return document.metadata.draft || HashSet.has(selectedRoutes, document.route)
            ? []
            : [
                navigationDiagnostic(
                  source,
                  "navigation.unlisted",
                  document.route,
                  `Published page ${document.source} is unlisted. Select its page or directory, or set unlisted to "append" or "omit".`,
                ),
              ]
        })),
  ]
  const resolveLinks = (field: "shortcuts" | "entryPoints") => {
    return Array.map(options[field] ?? [], (shortcut, index) => {
      return {
        title: shortcut.title,
        ...resolveNavigationPage(
          selectionContext,
          "/",
          shortcut.target,
          source,
          `${field}[${index}].target`,
        ),
      }
    })
  }
  const shortcuts = resolveLinks("shortcuts")
  const entryPoints = resolveLinks("entryPoints")
  const linksFrom = (links: typeof shortcuts) => {
    return Array.flatMap(links, ({ title, document }) => {
      return document === undefined ? [] : [{ title, route: document.route }]
    })
  }

  return {
    entries: navigation,
    shortcuts: linksFrom(shortcuts),
    entryPoints: linksFrom(entryPoints),
    diagnostics: [
      ...diagnostics,
      ...Array.flatMap([...shortcuts, ...entryPoints], ({ diagnostic }) => {
        return diagnostic === undefined ? [] : [diagnostic]
      }),
    ],
  }
}
