import { Array, Data, Effect, HashMap, HashSet, Option, Order, pipe, Schema } from "effect"
import { configuredNavigationFor } from "./ConfiguredNavigation.js"
import { type Document, guideIdentity } from "./Document.js"
import { incomingLinksFor } from "./DocumentRelations.js"
import type { IndexOptions } from "./IndexOptions.js"
import { resolveLink } from "./LinkResolution.js"
import type { NavigationNode } from "./Navigation.js"
import { resolveNavigationSections } from "./NavigationSections.js"
import { resolvePageAliases } from "./PageAliases.js"

export { allocateHeadings, anchorIdPattern, reservedPageAnchors } from "./Headings.js"

export { NavigationNode, navigationContains } from "./Navigation.js"

export const Diagnostic = Schema.Struct({
  kind: Schema.Literals(["route", "link", "anchor", "draft", "asset", "reference", "navigation"]),
  source: Schema.String,
  target: Schema.String,
  detail: Schema.String,
  suggestion: Schema.optionalKey(Schema.String),
})

export type Diagnostic = typeof Diagnostic.Type

export class InvalidDocumentIndex extends Data.TaggedError("InvalidDocumentIndex")<{
  readonly diagnostics: ReadonlyArray<Diagnostic>
}> {
  override get message() {
    return pipe(
      this.diagnostics,
      Array.map((diagnostic) => {
        return `${diagnostic.source}: ${diagnostic.kind} ${diagnostic.target} — ${diagnostic.detail}`
      }),
      Array.join("\n"),
    )
  }
}

export interface DocumentIndex {
  readonly documents: ReadonlyArray<Document>
  readonly incomingLinks: HashMap.HashMap<string, ReadonlyArray<string>>
  readonly byId: HashMap.HashMap<string, Document>
  readonly byRoute: HashMap.HashMap<string, Document>
  readonly byReference: HashMap.HashMap<string, Document>
  readonly sectionNavigation?: Omit<ReturnType<typeof resolveNavigationSections>, "diagnostics">
  readonly navigation: ReadonlyArray<NavigationNode>
  readonly entryPoints: ReadonlyArray<{ readonly title: string; readonly route: string }>
  readonly shortcuts: ReadonlyArray<{ readonly title: string; readonly route: string }>
}

export const buildDocumentIndex = Effect.fn("stato.buildDocumentIndex")(function* (
  candidates: ReadonlyArray<Document>,
  options: IndexOptions,
) {
  const sorted = Array.sort(
    candidates,
    Order.make((left: Document, right: Document) => {
      return Order.Number(left.source.localeCompare(right.source, "en"), 0)
    }),
  )

  const state = Array.reduce(
    sorted,
    {
      routes: HashMap.empty<string, Document>(),
      spellings: HashMap.empty<string, Document>(),
      ids: HashSet.empty<string>(),
      guideKeys: HashMap.empty<string, Document>(),
      references: HashMap.empty<string, Document>(),
      diagnostics: Array.empty<Diagnostic>(),
    },
    (state, document) => {
      const spelling = document.route.toLowerCase()
      const previous = HashMap.get(state.spellings, spelling)
      const identity = guideIdentity(document)
      const previousGuide =
        identity === undefined ? Option.none<Document>() : HashMap.get(state.guideKeys, identity)
      const previousReference =
        document.reference === undefined
          ? Option.none<Document>()
          : HashMap.get(state.references, document.reference)

      const invalid: ReadonlyArray<Diagnostic> =
        !/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(document.route) || document.id.trim() === ""
          ? [
              {
                kind: "route",
                source: document.source,
                target: document.route,
                detail: "Expected a canonical directory route and a nonempty identity.",
              },
            ]
          : []

      const duplicate: ReadonlyArray<Diagnostic> =
        Option.isSome(previous) || HashSet.has(state.ids, document.id)
          ? [
              {
                kind: "route",
                source: document.source,
                target: document.route,
                detail: `Duplicate route or identity${Option.match(previous, {
                  onNone: () => {
                    return ""
                  },
                  onSome: (page) => {
                    return ` also belongs to ${page.source}`
                  },
                })}.`,
              },
            ]
          : []

      return {
        routes: HashMap.set(state.routes, document.route, document),
        spellings: HashMap.set(state.spellings, spelling, document),
        ids: HashSet.add(state.ids, document.id),
        guideKeys:
          identity === undefined
            ? state.guideKeys
            : HashMap.set(state.guideKeys, identity, document),
        references:
          document.reference === undefined
            ? state.references
            : HashMap.set(state.references, document.reference, document),
        diagnostics: [
          ...state.diagnostics,
          ...invalid,
          ...duplicate,
          ...(Option.isSome(previousGuide)
            ? [
                {
                  kind: "route" as const,
                  source: document.source,
                  target: document.guideKey ?? "",
                  detail: `Duplicate guide key also belongs to ${previousGuide.value.source}.`,
                },
              ]
            : []),
          ...(Option.isSome(previousReference)
            ? [
                {
                  kind: "reference" as const,
                  source: document.source,
                  target: document.reference ?? "",
                  detail: `Duplicate reference also belongs to ${previousReference.value.source}.`,
                },
              ]
            : []),
        ],
      }
    },
  )

  const bySource = HashMap.fromIterable(
    Array.map(sorted, (document) => {
      const source =
        document.mount === undefined
          ? document.source
          : `${document.mount.root}/${document.mount.sourcePath}`

      return [source, document] as const
    }),
  )

  const aliases = resolvePageAliases(state.routes, state.references, options)
  const linkRoutes = HashMap.union(state.routes, aliases.pages)

  const resolved = Array.map(
    Array.filter(sorted, (document) => {
      return options.development || !document.metadata.draft
    }),
    (document) => {
      const links = Array.map(document.links, (link) => {
        return resolveLink(
          document,
          link,
          bySource,
          linkRoutes,
          options,
          state.references,
          aliases.resources,
        )
      })

      return {
        document: {
          ...document,
          links: Array.map(links, (entry) => {
            return entry.link
          }),
        },
        diagnostics: Array.flatMap(links, (entry) => {
          return entry.diagnostics
        }),
      }
    },
  )

  const documents = Array.map(resolved, (entry) => {
    return entry.document
  })
  const navigation = configuredNavigationFor(documents, sorted, options)

  const { diagnostics: sectionDiagnostics, ...sectionNavigation } = resolveNavigationSections(
    navigation.entries,
    options.navigationSections ?? [],
    options.configurationSource ?? "stato.config.ts",
  )
  const diagnostics = [
    ...aliases.diagnostics,
    ...sectionDiagnostics,
    ...navigation.diagnostics,
    ...state.diagnostics,
    ...Array.flatMap(resolved, (entry) => {
      return entry.diagnostics
    }),
  ]

  if (diagnostics.length) {
    return yield* new InvalidDocumentIndex({ diagnostics })
  }

  return {
    documents,
    aliases,
    incomingLinks: incomingLinksFor(documents),
    byId: HashMap.fromIterable(
      Array.map(documents, (document) => {
        return [document.id, document] as const
      }),
    ),
    byRoute: HashMap.fromIterable(
      Array.map(documents, (document) => {
        return [document.route, document] as const
      }),
    ),
    navigation: navigation.entries,
    ...(sectionNavigation.sections.length === 0 ? {} : { sectionNavigation }),
    shortcuts: navigation.shortcuts,
    entryPoints: navigation.entryPoints,
    byReference: HashMap.fromIterable(
      Array.flatMap(documents, (document) => {
        return document.reference === undefined ? [] : [[document.reference, document] as const]
      }),
    ),
  } satisfies DocumentIndex & { readonly aliases: typeof aliases }
})
