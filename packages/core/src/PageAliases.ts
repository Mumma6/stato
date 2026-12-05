import { Array, HashMap, HashSet, Option, Record } from "effect"
import type { Document } from "./Document.js"
import type { Diagnostic } from "./DocumentIndex.js"
import type { IndexOptions } from "./IndexOptions.js"

/** Resolve every old URL directly to its published owner. Alias chains cannot become cycles. */
export const resolvePageAliases = (
  routes: HashMap.HashMap<string, Document>,
  references: HashMap.HashMap<string, Document>,
  options: IndexOptions,
) => {
  const selections = Record.toEntries(options.aliases ?? {})
  const initial = {
    pages: HashMap.empty<string, Document>(),
    resources: HashMap.empty<string, string>(),
    diagnostics: Array.empty<Diagnostic>(),
  }
  if (selections.length === 0) {
    return initial
  }

  // A portable directory build must also work on case-insensitive file systems.
  const occupied = HashSet.fromIterable(
    Array.map(Array.fromIterable(HashMap.keys(routes)), (route) => {
      return route.toLowerCase()
    }),
  )
  const spellings = Array.groupBy(selections, ([route]) => {
    return route.toLowerCase()
  })
  const assets = Array.map(options.assets ?? [], (asset) => {
    return asset.toLowerCase()
  })
  return Array.reduce(selections, initial, (state, [route, target]) => {
    const folded = route.toLowerCase()
    const fail = (detail: string) => {
      const diagnostic: Diagnostic = {
        kind: "route",
        source: `${options.configurationSource ?? "stato.config.ts"}:aliases`,
        target: route,
        detail,
      }

      return { ...state, diagnostics: [...state.diagnostics, diagnostic] }
    }

    if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(route)) {
      return fail("Use a site-relative directory route ending in / for the old address.")
    }

    if (
      HashSet.has(occupied, folded) ||
      (spellings[folded]?.length ?? 0) > 1 ||
      Array.some(assets, (asset) => {
        return (
          folded.startsWith(`${asset}/`) ||
          asset === `${folded}index.html` ||
          asset.startsWith(`${folded}index.html/`)
        )
      })
    ) {
      return fail(
        "The old address conflicts with a page, another alias, a file or a reserved route. Address comparisons ignore case.",
      )
    }

    const destination = target.startsWith("@ref/")
      ? HashMap.get(references, target.slice(5))
      : HashMap.get(routes, target)

    if (Option.isNone(destination) || (destination.value.metadata.draft && !options.development)) {
      return fail(`Select a published page or stable reference directly. Target: ${target}`)
    }

    const page = destination.value
    const download = options.downloads?.[page.route]

    if (
      download !== undefined &&
      assets.some((asset) => {
        return (
          asset === `${folded}${download.toLowerCase()}` ||
          asset.startsWith(`${folded}${download.toLowerCase()}/`)
        )
      })
    ) {
      return fail(
        `The archived download ${route}${download} would replace a public file or directory.`,
      )
    }

    return {
      ...state,
      pages: HashMap.set(state.pages, route, page),
      resources:
        download !== undefined
          ? HashMap.set(state.resources, `${route}${download}`, `${page.route}${download}`)
          : state.resources,
    }
  })
}
