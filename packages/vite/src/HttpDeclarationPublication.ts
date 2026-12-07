import { type DocumentIndex, documentAnchorsFor } from "@stato/core"
import type {
  DeclarationKey,
  DeclarationRecord,
  HttpDeclarationEdge,
  OpenApiEvidence,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option } from "effect"

interface HttpOperationDeclaration {
  readonly anchor: string
  readonly operationId: string
  readonly method: string
  readonly path: string
  readonly pointer: string
  readonly parameters: ReadonlyArray<{
    readonly name: string
    readonly location: string
    readonly required: boolean
  }>
  readonly slots: ReadonlyArray<
    Pick<HttpDeclarationEdge, "role" | "slot" | "wire" | "required" | "direction"> & {
      readonly pointer: string
      readonly target?: string
      readonly component?: string
    }
  >
}

export interface HttpDeclaration {
  readonly documentId: string
  readonly name: string
  readonly download: string
  readonly origin: OpenApiEvidence["origin"]
  readonly sourceFile?: string
  readonly sha256: string
  readonly operations: ReadonlyArray<HttpOperationDeclaration>
}

export const httpCatalogFacts = (
  owner: string,
  index: DocumentIndex,
  base: string,
  declarations: ReadonlyArray<HttpDeclaration>,
  selected: HashMap.HashMap<string, DeclarationKey>,
) => {
  const pages = Array.flatMap(
    declarations,
    ({ documentId, name, download, origin, sha256, sourceFile, operations }) => {
      const document = Option.getOrUndefined(HashMap.get(index.byId, documentId))
      if (document === undefined || document.metadata.draft) {
        return []
      }

      const route = `${base}${document.route.slice(1)}`
      const anchors = documentAnchorsFor(document)
      const evidence = (pointer: string): OpenApiEvidence => {
        return {
          kind: "declared",
          basis: "openapi",
          origin,
          ...(sourceFile === undefined ? {} : { sourceFile }),
          location: { kind: "artifact", path: `${base}${download.slice(1)}`, pointer, sha256 },
        }
      }
      const root: DeclarationKey = {
        package: owner,
        kind: "http-api",
        name,
        path: [],
        side: "encoded",
      }
      const byOperation = Array.groupBy(operations, ({ operationId }) => {
        return operationId ?? ""
      })
      const projected = Array.flatMap(Object.values(byOperation), ([operation, ...others]) => {
        if (
          !operation.operationId?.trim() ||
          others.length > 0 ||
          !anchors.includes(operation.anchor)
        ) {
          return []
        }

        const key: DeclarationKey = {
          ...root,
          path: [{ kind: "operation", key: operation.operationId }],
        }
        const record: DeclarationRecord = {
          key,
          citation: { route, fragment: operation.anchor },
          evidence: [evidence(operation.pointer)],
          facts: [
            {
              kind: "http-operation",
              method: operation.method,
              path: operation.path,
              operationId: operation.operationId,
              parameters: operation.parameters,
            },
          ],
        }
        const edges = Array.map(
          operation.slots,
          ({ target, pointer, component, ...slot }): HttpDeclarationEdge => {
            const match =
              target === undefined
                ? undefined
                : Option.getOrUndefined(HashMap.get(selected, target))

            return {
              from: key,
              ...slot,
              to:
                match !== undefined
                  ? { kind: "selected", key: match }
                  : component === undefined
                    ? { kind: "inline" }
                    : {
                        kind: "unknown",
                        reason: `No selected encoded Schema is established for OpenAPI component ${component}.`,
                      },
              evidence: [evidence(pointer)],
            }
          },
        )

        return [{ record, edges }]
      })

      const record: DeclarationRecord = {
        key: root,
        citation: { route },
        ...(document.metadata.description === undefined
          ? {}
          : { description: document.metadata.description }),
        evidence: [evidence("/paths")],
        facts:
          projected.length === operations.length
            ? []
            : [
                {
                  kind: "http-limit",
                  reason:
                    "Operations with missing or ambiguous operation IDs or unavailable public anchors are omitted.",
                },
              ],
      }

      return [
        {
          records: [
            record,
            ...Array.map(projected, ({ record }) => {
              return record
            }),
          ],
          edges: Array.flatMap(projected, ({ edges }) => {
            return edges
          }),
        },
      ]
    },
  )

  return {
    records: Array.flatMap(pages, ({ records }) => {
      return records
    }),
    edges: Array.flatMap(pages, ({ edges }) => {
      return edges
    }),
  }
}
