import {
  type DeclarationCatalog,
  type DeclarationEdge,
  type DeclarationKey,
  type DeclarationRecord,
  declarationRowKey,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option, Order } from "effect"

type Catalog = typeof DeclarationCatalog.Type

export interface ContractUseStep {
  readonly from: DeclarationKey
  readonly to: DeclarationKey
  readonly role: DeclarationEdge["role"]
  readonly citation: DeclarationRecord["citation"]
  readonly evidence: DeclarationEdge["evidence"]
}

export interface ContractUse {
  readonly declaration: DeclarationRecord
  readonly path: ReadonlyArray<ContractUseStep>
}

export const publicationOrder = <Value>(
  values: ReadonlyArray<Value>,
  key: (value: Value) => string,
) => {
  return Array.sort(values, Order.mapInput(Order.String, key))
}

/** Follow incoming selected relationships only. First discovery gives the shortest trace. */
export const traceContractUses = (catalog: Catalog, seeds: ReadonlyArray<DeclarationKey>) => {
  const records = HashMap.fromIterable(
    Array.map(catalog.records, (record) => {
      return [declarationRowKey(record.key), record] as const
    }),
  )
  const incoming = Array.groupBy(
    Array.flatMap(catalog.edges, (edge) => {
      return edge.to.kind === "selected" ? [{ ...edge, target: edge.to.key }] : []
    }),
    ({ target }) => {
      return declarationRowKey(target)
    },
  )
  const queue: Array<ContractUse> = []
  const visited = new Map<string, ContractUse>()
  const enqueue = (declaration: DeclarationRecord, path: ReadonlyArray<ContractUseStep>) => {
    const key = declarationRowKey(declaration.key)
    if (!visited.has(key)) {
      const use = { declaration, path }
      visited.set(key, use)
      queue.push(use)
    }
  }

  for (const seed of publicationOrder(seeds, declarationRowKey)) {
    const row = Option.getOrUndefined(HashMap.get(records, declarationRowKey(seed)))
    if (row !== undefined) {
      enqueue(row, [])
    }
  }

  for (const use of queue) {
    const key = declarationRowKey(use.declaration.key)
    const edges = publicationOrder(incoming[key] ?? [], (edge) => {
      return JSON.stringify([declarationRowKey(edge.from), edge.role, edge.slot])
    })

    for (const edge of edges) {
      const source = Option.getOrUndefined(HashMap.get(records, declarationRowKey(edge.from)))
      if (source !== undefined) {
        enqueue(source, [
          {
            from: edge.from,
            to: edge.target,
            role: edge.role,
            citation: "citation" in edge ? edge.citation : source.citation,
            evidence: edge.evidence,
          },
          ...use.path,
        ])
      }
    }
  }

  return visited
}
