import * as path from "node:path"
import type { Document, DocumentIndex } from "@stato/core"
import type {
  DeclarationKey,
  DeclarationRecord,
  GuideDeclarationEdge,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option } from "effect"
import type { GuideCodeExample } from "./CodeExampleEvidence.js"
import type { Page } from "./content.js"
import type { VerifiedExample } from "./ExampleVerifier.js"
import { programCheckFacts } from "./ProgramExamplePublication.js"

interface Roots {
  readonly project: string
  readonly content: string
}

const sourcePath = (roots: Roots, document: Document, partial?: string) => {
  const relative = partial ?? document.mount?.sourcePath ?? document.source
  const root = document.mount?.root ?? roots.content
  const local = path.relative(roots.project, path.resolve(root, relative))

  return local === ".." || local.startsWith(`..${path.sep}`) || path.isAbsolute(local)
    ? relative
    : local.split(path.sep).join("/")
}

const authored = (path: string) => {
  return { kind: "authored", basis: "markdown", location: { kind: "source", path } } as const
}

const publicRoute = (base: string, document: Document) => {
  return `${base}${document.route.slice(1)}`
}

export const guideCatalogFacts = (
  owner: string,
  index: DocumentIndex,
  base: string,
  declarations: ReadonlyArray<DeclarationRecord>,
  examples: ReadonlyArray<GuideCodeExample>,
  roots: Roots,
  verified: ReadonlyArray<VerifiedExample>,
  authoredPages: ReadonlyArray<Page>,
) => {
  const targets = HashMap.fromIterable(
    Array.map(declarations, ({ citation, key }) => {
      return [
        citation.fragment === undefined
          ? citation.route
          : `${citation.route}#${encodeURIComponent(citation.fragment.toWellFormed())}`,
        key,
      ] as const
    }),
  )
  const codeExamples = Array.groupBy(examples, (example) => {
    return example.documentId
  })
  const projectChecks = programCheckFacts(verified, authoredPages, roots.project, roots.content)
  const guides = Array.flatMap(index.documents, (guide) => {
    if (guide.guideKey === undefined || guide.reference !== undefined || guide.metadata.draft) {
      return []
    }

    const citation = { route: publicRoute(base, guide) }
    const key: DeclarationKey = {
      package: guide.mount?.package ?? owner,
      kind: "guide",
      name: guide.guideKey,
      path: [],
      side: "none",
    }
    const mentions = Array.flatMap(guide.links, (link): ReadonlyArray<GuideDeclarationEdge> => {
      const target =
        link.documentId === undefined
          ? undefined
          : Option.getOrUndefined(HashMap.get(index.byId, link.documentId))

      if (target === undefined || target.metadata.draft || link.image) {
        return []
      }

      const route = publicRoute(base, target)
      const fragment = link.href?.split("#")[1]
      const address = fragment === undefined ? route : `${route}#${fragment}`
      const declaration = Option.getOrUndefined(
        Option.orElse(HashMap.get(targets, address), () => {
          return HashMap.get(targets, route)
        }),
      )

      if (declaration === undefined) {
        return []
      }

      const source = sourcePath(roots, guide, link.partial?.sourcePath)

      return [
        {
          from: key,
          role: link.usage === "schema-embed" ? "embeds" : "mentions",
          slot: [source, address],
          to: { kind: "selected", key: declaration },
          citation,
          evidence: [authored(source)],
        },
      ]
    })

    const included = codeExamples[guide.id] ?? []
    const checks = Array.flatMap(included, (example): ReadonlyArray<GuideDeclarationEdge> => {
      if (example.reference === undefined || example.source === undefined) {
        return []
      }

      const identity = example.reference.slice("@ref/".length)
      const document = Option.getOrUndefined(HashMap.get(index.byReference, identity))
      const declaration =
        document === undefined || document.metadata.draft
          ? undefined
          : Option.getOrUndefined(HashMap.get(targets, publicRoute(base, document)))

      return [
        {
          from: key,
          role: example.verified ? "verifies-json" : "example-input",
          slot: [example.source, String(example.fence), identity],
          to:
            declaration?.kind === "schema" && declaration.side === "encoded"
              ? { kind: "selected", key: declaration }
              : {
                  kind: "unknown",
                  reason: "No published encoded Schema catalog record is available.",
                },
          citation,
          fence: example.fence,
          evidence: example.verified
            ? [
                {
                  kind: "observed",
                  basis: "schema-json-check",
                  location: { kind: "source", path: example.source },
                },
              ]
            : [authored(example.source)],
        },
      ]
    })

    const record: DeclarationRecord = {
      key,
      citation,
      ...(guide.metadata.description === undefined
        ? {}
        : { description: guide.metadata.description }),
      evidence: [authored(sourcePath(roots, guide))],
      facts: [
        ...projectChecks(guide.id, included),
        ...Array.map(included, ({ fence, source, region }) => {
          return {
            kind: "guide-example" as const,
            fence,
            ...(source === undefined ? {} : { source }),
            ...(region === undefined ? {} : { region }),
          }
        }),
      ],
    }

    return [
      {
        record,
        edges: [
          ...Array.dedupeWith(mentions, (left, right) => {
            return (
              left.role === right.role &&
              left.slot[0] === right.slot[0] &&
              left.slot[1] === right.slot[1]
            )
          }),
          ...checks,
        ],
      },
    ]
  })

  return {
    records: Array.map(guides, ({ record }) => {
      return record
    }),
    edges: Array.flatMap(guides, ({ edges }) => {
      return edges
    }),
  }
}
