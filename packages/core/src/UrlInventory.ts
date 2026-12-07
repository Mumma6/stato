import { Array, HashMap, HashSet, Option, Order, Schema } from "effect"
import { type Document, guideIdentity } from "./Document.js"
import type { DocumentIndex } from "./DocumentIndex.js"
import { GuideRevisionFields } from "./PageMetadata.js"
import { layoutAnchorsFor } from "./PublicAnchors.js"

const Address = Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/))
const InventoryAnchor = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  kind: Schema.Literals(["heading", "declaration", "layout"]),
  aliases: Schema.Array(Schema.String),
})
const InventoryPage = Schema.Struct({
  ...GuideRevisionFields,
  route: Address,
  identity: Schema.String,
  title: Schema.String,
  aliases: Schema.Array(Address),
  anchors: Schema.Array(InventoryAnchor),
})

export const UrlInventory = Schema.Struct({
  version: Schema.Literal(1),
  base: Address,
  pages: Schema.Array(InventoryPage),
})

export type UrlInventory = typeof UrlInventory.Type

const ForeignRoute = Schema.String.check(
  Schema.isPattern(/^\/(?:(?:[^/?#\\\s\p{Cc}]+\/)*[^/?#\\\s\p{Cc}]+\/?)?$/u),
)
const ForeignBaseline = Schema.Record(Schema.String, Schema.Array(Schema.String)).check(
  Schema.makeFilter((routes) => {
    const invalid = Array.findFirst(Object.keys(routes), (route) => {
      return !Schema.is(ForeignRoute)(route)
    })

    return Option.isSome(invalid)
      ? {
          path: [invalid.value],
          issue: "Use a public route starting with /, without a query or fragment.",
        }
      : undefined
  }),
)

export const UrlBaseline = Schema.Union([UrlInventory, ForeignBaseline])

export const UrlExceptions = Schema.Record(Schema.String, Schema.Trim.check(Schema.isNonEmpty()))

export const inventoryFilename = "stato-urls.json"

export const urlInventoryFor = (
  index: DocumentIndex,
  base: string,
  aliases: HashMap.HashMap<string, Document>,
): UrlInventory => {
  const routes = Array.groupBy(Array.fromIterable(aliases), ([, document]) => {
    return document.route
  })
  const published = Array.filter(index.documents, (document) => {
    return !document.metadata.draft
  })

  return {
    version: 1,
    base,
    pages: Array.map(
      Array.sort(
        published,
        Order.mapInput(Order.String, (document: Document) => {
          return document.route
        }),
      ),
      (document) => {
        return {
          route: document.route,
          identity:
            document.reference ??
            guideIdentity(document) ??
            (document.mount === undefined
              ? document.source
              : `mounted:${encodeURIComponent(document.mount.package)}:${encodeURIComponent(document.mount.route)}:${document.mount.sourcePath}`),
          title: document.metadata.title,
          ...(document.metadata.sourceRevision === undefined
            ? {}
            : { sourceRevision: document.metadata.sourceRevision }),
          ...(document.metadata.translatedFromLocale === undefined
            ? {}
            : { translatedFromLocale: document.metadata.translatedFromLocale }),
          ...(document.metadata.translatedFromRevision === undefined
            ? {}
            : { translatedFromRevision: document.metadata.translatedFromRevision }),
          aliases: Array.sort(
            Array.map(routes[document.route] ?? [], ([route]) => {
              return route
            }),
            Order.String,
          ),
          anchors: [
            ...Array.map(layoutAnchorsFor(document), (id) => {
              return { id, label: id, kind: "layout" as const, aliases: [] }
            }),
            ...Array.flatMap(document.headings, (heading) => {
              return [
                {
                  id: heading.id,
                  label: heading.text,
                  kind: "heading" as const,
                  aliases: heading.aliases ?? [],
                },
                ...Array.flatMap(heading.declarations ?? [], (declaration) => {
                  return declaration.id === undefined
                    ? []
                    : [
                        {
                          id: declaration.id,
                          label: declaration.name,
                          kind: "declaration" as const,
                          aliases: [],
                        },
                      ]
                }),
              ]
            }),
          ],
        }
      },
    ),
  }
}

export interface UrlFinding {
  readonly code: "missing-route" | "missing-anchor"
  readonly address: string
  readonly kind?: "heading" | "declaration" | "layout"
  readonly suggestion?: string
  readonly exception?: string
}

export const publicInventoryRoute = (base: string, route: string) => {
  return `${base}${route.slice(1)}`
}

export const baselinePages = (
  previous: typeof UrlBaseline.Type,
): ReadonlyArray<{
  readonly route: string
  readonly identity: string | undefined
  readonly anchors: ReadonlyArray<{
    readonly id: string
    readonly label: string | undefined
    readonly kind: UrlFinding["kind"]
    readonly aliases: ReadonlyArray<string>
  }>
}> => {
  return Schema.is(UrlInventory)(previous)
    ? Array.flatMap(previous.pages, (page) => {
        return Array.map([page.route, ...page.aliases], (route) => {
          return {
            route: publicInventoryRoute(previous.base, route),
            identity: page.identity,
            anchors: page.anchors,
          }
        })
      })
    : Array.map(Object.entries(previous), ([route, ids]) => {
        return {
          route,
          identity: undefined,
          anchors: Array.map(ids, (id) => {
            return { id, label: undefined, kind: undefined, aliases: [] }
          }),
        }
      })
}

export const indexInventoryRoutes = (current: UrlInventory) => {
  return HashMap.fromIterable(
    Array.flatMap(current.pages, (page) => {
      return Array.map([page.route, ...page.aliases], (route) => {
        return [publicInventoryRoute(current.base, route), page] as const
      })
    }),
  )
}

export const compareUrlInventories = (
  previous: typeof UrlBaseline.Type,
  current: UrlInventory,
  exceptions: typeof UrlExceptions.Type = {},
): ReadonlyArray<UrlFinding> => {
  const routes = indexInventoryRoutes(current)
  const identities = Array.groupBy(current.pages, (page) => {
    return page.identity
  })
  const old = baselinePages(previous)

  return Array.flatMap(old, ({ route, identity, anchors }): ReadonlyArray<UrlFinding> => {
    const canonicalRoute = route.endsWith("/") ? route : `${route}/`
    const page = Option.getOrUndefined(HashMap.get(routes, canonicalRoute))
    const alternatives = identity === undefined ? [] : (identities[identity] ?? [])
    const replacement = alternatives.length === 1 ? alternatives[0] : undefined
    const suggestedRoute =
      replacement === undefined ? undefined : publicInventoryRoute(current.base, replacement.route)
    const comparable = page ?? replacement
    const available = HashSet.fromIterable(
      Array.flatMap(comparable?.anchors ?? [], ({ id, aliases }) => {
        return [id, ...aliases]
      }),
    )
    const missing = (
      code: UrlFinding["code"],
      address: string,
      suggestion?: string,
      kind?: UrlFinding["kind"],
    ): UrlFinding => {
      const exception = Object.hasOwn(exceptions, address) ? exceptions[address] : undefined

      return {
        code,
        address,
        ...(suggestion === undefined ? {} : { suggestion }),
        ...(kind === undefined ? {} : { kind }),
        ...(exception === undefined ? {} : { exception }),
      }
    }

    return [
      ...(page === undefined ? [missing("missing-route", route, suggestedRoute)] : []),
      ...Array.flatMap(anchors, ({ id, label, kind, aliases }) => {
        const sameLabel = Array.filter(comparable?.anchors ?? [], (anchor) => {
          return anchor.kind === kind && anchor.label === label
        })
        const inferred = sameLabel.length === 1 ? sameLabel[0]?.id : undefined
        const destination =
          comparable === undefined
            ? undefined
            : publicInventoryRoute(current.base, comparable.route)

        return Array.flatMap(Array.dedupe([id, ...aliases]), (fragment) => {
          if (page !== undefined && HashSet.has(available, fragment)) {
            return []
          }

          const suggestedId = HashSet.has(available, fragment) ? fragment : inferred
          const suggestion =
            destination === undefined || suggestedId === undefined
              ? undefined
              : `${destination}#${encodeURIComponent(suggestedId)}`

          return [missing("missing-anchor", `${route}#${fragment}`, suggestion, kind)]
        })
      }),
    ]
  })
}
