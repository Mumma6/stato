import { createHash } from "node:crypto"
import {
  type DeclarationCatalog,
  type DeclarationEdge,
  declarationRowKey,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option } from "effect"

export const declarationDiscoveryDirectory = "stato-facts"
const maximumBytes = 12 * 1024
const maximumEdges = 16

type FactFile =
  | { readonly omitted: true }
  | { readonly omitted: false; readonly id: string; readonly content: string }

const json = (value: unknown) => {
  return `${JSON.stringify(value)}\n`
}

const sha256 = (value: string) => {
  return createHash("sha256").update(value).digest("hex")
}

export const publishDeclarationDiscovery = (
  catalog: typeof DeclarationCatalog.Type,
  base: string,
) => {
  const packages = Array.flatMap(catalog.packages, ({ name, release }) => {
    return release.state === "known" ? [{ name, release: release.value }] : []
  })
  if (packages.length === 0) {
    return undefined
  }

  const releases = HashMap.fromIterable(
    Array.map(packages, ({ name, release }) => {
      return [name, release] as const
    }),
  )
  const neighbors = Array.groupBy(
    Array.flatMap(catalog.edges, (edge) => {
      const from = declarationRowKey(edge.from)
      const to = edge.to.kind === "selected" ? declarationRowKey(edge.to.key) : from

      return from === to
        ? [{ row: from, edge }]
        : [
            { row: from, edge },
            { row: to, edge },
          ]
    }),
    ({ row }) => {
      return row
    },
  )
  const records = Array.flatMap(
    catalog.records,
    ({ key, citation, ...details }): ReadonlyArray<FactFile> => {
      const release = Option.getOrUndefined(HashMap.get(releases, key.package))
      if (release === undefined) {
        return []
      }

      const row = declarationRowKey(key)
      const edges = neighbors[row] ?? []
      const header = { version: 1, release, key, citation }
      const empty = json({
        ...header,
        record: null,
        edges: [],
        coverage: { record: "catalog-only", omittedEdges: edges.length },
      })
      if (Buffer.byteLength(empty) > maximumBytes) {
        return [{ omitted: true as const }]
      }

      const contentFor = (selected: ReadonlyArray<DeclarationEdge>) => {
        return json({
          ...header,
          record: details,
          edges: selected,
          coverage: { record: "included", omittedEdges: edges.length - selected.length },
        })
      }
      const limit = contentFor([])
      const bounded =
        Buffer.byteLength(limit) > maximumBytes
          ? empty
          : Array.reduce(
              edges.slice(0, maximumEdges),
              { edges: Array.empty<DeclarationEdge>(), content: limit },
              (previous, { edge }) => {
                const next = [...previous.edges, edge]
                const content = contentFor(next)

                return Buffer.byteLength(content) <= maximumBytes
                  ? { edges: next, content }
                  : previous
              },
            ).content
      const id = sha256(JSON.stringify([release, row]))

      return [{ omitted: false as const, id, content: bounded }]
    },
  )
  const digest = createHash("sha256")
  Array.forEach(records, (record) => {
    if (!record.omitted) {
      digest.update(record.id)
      digest.update(record.content)
    }
  })
  const directory = `${declarationDiscoveryDirectory}/v1/${digest.digest("hex")}/`

  return {
    descriptor: {
      version: 1 as const,
      directory: `${base}${directory}`,
      packages,
      maximumBytes,
      maximumEdges,
      omittedRecords: Array.filter(records, ({ omitted }) => {
        return omitted
      }).length,
    },
    resources: Array.flatMap(records, (record) => {
      return record.omitted
        ? []
        : [
            {
              fileName: `${directory}${record.id}.json`,
              contentType: "application/json; charset=utf-8",
              content: record.content,
            },
          ]
    }),
  }
}
