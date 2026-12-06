import type { DeclarationUses, DocumentIndex } from "@stato/core"
import {
  type DeclarationCatalog,
  type DeclarationEdge,
  declarationRowKey,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option, Record } from "effect"

const labels = {
  "http-request": "HTTP requests",
  "http-response": "HTTP responses",
  "http-error": "HTTP errors",
  "rpc-payload": "RPC payloads",
  "rpc-result": "RPC results",
  "rpc-stream-item": "RPC stream items",
  "rpc-error": "RPC errors",
  mentions: "Guide links",
  embeds: "Schema embeds",
  "example-input": "Authored example inputs",
  "verifies-json": "Verified JSON examples",
} satisfies Record<DeclarationEdge["role"], string>

export const declarationReverseLinks = (
  catalog: typeof DeclarationCatalog.Type,
  index: DocumentIndex,
  base: string,
) => {
  const documents = HashMap.fromIterable(
    Array.flatMap(index.documents, (document) => {
      return document.metadata.draft
        ? []
        : [[`${base}${document.route.slice(1)}`, document.metadata.title] as const]
    }),
  )
  const records = HashMap.fromIterable(
    Array.map(catalog.records, (record) => {
      return [declarationRowKey(record.key), record] as const
    }),
  )
  const unresolved = Array.reduce(catalog.edges, 0, (count, edge) => {
    return count + (edge.to.kind === "unknown" ? 1 : 0)
  })
  const uses = Array.flatMap(catalog.edges, (edge) => {
    if (edge.to.kind !== "selected") {
      return []
    }

    const source = Option.getOrUndefined(HashMap.get(records, declarationRowKey(edge.from)))
    const target = Option.getOrUndefined(HashMap.get(records, declarationRowKey(edge.to.key)))
    if (source === undefined || target === undefined) {
      return []
    }

    const citation = "citation" in edge ? edge.citation : source.citation
    const title = Option.getOrUndefined(HashMap.get(documents, citation.route))
    if (title === undefined || !HashMap.has(documents, target.citation.route)) {
      return []
    }

    const operation = source.key.path[0]?.key
    const field = target.key.path
      .map(({ key }) => {
        return key
      })
      .join(".")
    const label = operation === undefined ? title : `${operation} · ${title}`
    const href =
      citation.fragment === undefined
        ? citation.route
        : `${citation.route}#${encodeURIComponent(citation.fragment.toWellFormed())}`

    return [
      {
        route: target.citation.route,
        role: edge.role,
        href,
        label: field === "" ? label : `${label} → ${field}`,
      },
    ]
  })

  return HashMap.fromIterable(
    Object.entries(
      Array.groupBy(uses, ({ route }) => {
        return route
      }),
    ).map(([route, rows]): readonly [string, DeclarationUses] => {
      const byRole = Array.groupBy(rows, ({ role }) => {
        return role
      })

      return [
        route,
        {
          unresolved,
          groups: Array.flatMap(Record.toEntries(labels), ([role, label]) => {
            const links = Array.dedupeWith(byRole[role] ?? [], (left, right) => {
              return left.href === right.href && left.label === right.label
            })

            return links.length === 0
              ? []
              : [
                  {
                    label,
                    links: Array.map(links, ({ label, href }) => {
                      return { label, href }
                    }),
                  },
                ]
          }),
        },
      ]
    }),
  )
}
