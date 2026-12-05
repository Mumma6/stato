import { Array, HashMap, HashSet, Option, Record } from "effect"
import type { Document } from "./Document.js"
import type { Diagnostic } from "./DocumentIndex.js"
import type { IndexOptions } from "./IndexOptions.js"
import { type NavigationEntry, navigationFor } from "./Navigation.js"

/** Resolve presentation selections against the publication set without changing that set. */
export const configuredNavigationFor = (
  published: ReadonlyArray<Document>,
  candidates: ReadonlyArray<Document>,
  options: IndexOptions,
): {
  readonly entries: ReadonlyArray<NavigationEntry>
  readonly diagnostics: ReadonlyArray<Diagnostic>
} => {
  const titles = options.navigationTitles ?? {}
  const source = options.configurationSource ?? "stato.config.ts"
  const diagnostic = (field: string, target: string, detail: string): Diagnostic => {
    return { kind: "navigation", source: `${source}:${field}`, target, detail }
  }
  const titleDiagnostics = Array.flatMap(Record.keys(titles), (route) => {
    const present = Array.some(published, (document) => {
      return document.route === route || (route !== "/" && document.route.startsWith(route))
    })

    return present
      ? []
      : [
          diagnostic(
            `navigationTitles[${JSON.stringify(route)}]`,
            route,
            "Navigation title must select a published page or directory.",
          ),
        ]
  })

  if (options.navigation === undefined) {
    return { entries: navigationFor(published, titles), diagnostics: titleDiagnostics }
  }

  const byRoute = HashMap.fromIterable(
    Array.map(candidates, (document) => {
      return [document.route, document] as const
    }),
  )
  const byReference = HashMap.fromIterable(
    Array.flatMap(candidates, (document) => {
      return document.reference === undefined ? [] : [[document.reference, document] as const]
    }),
  )
  const publishedIds = HashSet.fromIterable(
    Array.map(published, (document) => {
      return document.id
    }),
  )

  return Array.reduce(
    options.navigation,
    {
      entries: Array.empty<NavigationEntry>(),
      diagnostics: titleDiagnostics,
      seen: HashSet.empty<string>(),
    },
    (state, group, groupIndex) => {
      const selected = Array.reduce(
        group.pages,
        {
          entries: Array.empty<NavigationEntry>(),
          diagnostics: Array.empty<Diagnostic>(),
          seen: state.seen,
        },
        (selected, target, pageIndex) => {
          const field = `navigation[${groupIndex}].pages[${pageIndex}]`
          const destination = target.startsWith("@ref/")
            ? HashMap.get(byReference, target.slice(5))
            : HashMap.get(byRoute, target)

          return Option.match(destination, {
            onNone: () => {
              return {
                ...selected,
                diagnostics: [
                  ...selected.diagnostics,
                  diagnostic(
                    field,
                    target,
                    "Navigation must select an existing document, not a directory, asset or fragment.",
                  ),
                ],
              }
            },
            onSome: (document) => {
              if (!HashSet.has(publishedIds, document.id)) {
                return {
                  ...selected,
                  diagnostics: [
                    ...selected.diagnostics,
                    diagnostic(
                      field,
                      target,
                      "The selected document is a draft and is not published.",
                    ),
                  ],
                }
              }

              if (HashSet.has(selected.seen, document.id)) {
                return {
                  ...selected,
                  diagnostics: [
                    ...selected.diagnostics,
                    diagnostic(
                      field,
                      target,
                      "This document is already selected in navigation; each page may appear once.",
                    ),
                  ],
                }
              }

              return {
                ...selected,
                seen: HashSet.add(selected.seen, document.id),
                entries: [
                  ...selected.entries,
                  {
                    title: titles[document.route] ?? document.metadata.title,
                    route: document.route,
                    depth: 1,
                    group: group.title,
                  },
                ],
              }
            },
          })
        },
      )

      return {
        seen: selected.seen,
        entries: [...state.entries, { title: group.title, depth: 0 }, ...selected.entries],
        diagnostics: [...state.diagnostics, ...selected.diagnostics],
      }
    },
  )
}
