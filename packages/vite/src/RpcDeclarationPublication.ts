import { type DocumentIndex, documentAnchorsFor } from "@stato/core"
import type {
  DeclarationKey,
  DeclarationRecord,
  OpenRpcEvidence,
  RpcDeclarationEdge,
  RpcSourceEvidence,
} from "@stato/core/declaration-catalog"
import { Array, HashMap, Option } from "effect"

interface RpcSlot {
  readonly role: RpcDeclarationEdge["role"]
  readonly anchor: string
  readonly structuralType: string
  readonly wire?: string
  readonly pointer?: string
  readonly targets: ReadonlyArray<{ readonly identifier: string; readonly selection?: string }>
}

interface RpcMethodDeclaration {
  readonly name: string
  readonly anchor: string
  readonly pointer: string
  readonly parameterStructure: string
  readonly stream: boolean
  readonly combinedErrors: boolean
  readonly streamExtension?: string
  readonly wireErrors?: string
  readonly slots: ReadonlyArray<RpcSlot>
}

export interface RpcDeclaration {
  readonly documentId: string
  readonly name: string
  readonly download: string
  readonly methods: ReadonlyArray<RpcMethodDeclaration>
}

export const rpcCatalogFacts = (
  owner: string,
  index: DocumentIndex,
  base: string,
  declarations: ReadonlyArray<RpcDeclaration>,
  selected: HashMap.HashMap<string, DeclarationKey>,
  source: RpcSourceEvidence,
) => {
  const pages = Array.flatMap(declarations, ({ documentId, name, download, methods }) => {
    const document = Option.getOrUndefined(HashMap.get(index.byId, documentId))
    if (document === undefined || document.metadata.draft) {
      return []
    }

    const route = `${base}${document.route.slice(1)}`
    const anchors = documentAnchorsFor(document)
    const evidence = (pointer: string): OpenRpcEvidence => {
      return {
        kind: "declared",
        basis: "openrpc",
        location: { kind: "artifact", path: `${base}${download.slice(1)}`, pointer },
      }
    }
    const root: DeclarationKey = { package: owner, kind: "rpc", name, path: [], side: "encoded" }
    const projected = Array.flatMap(methods, (method) => {
      if (!anchors.includes(method.anchor)) {
        return []
      }

      const key: DeclarationKey = { ...root, path: [{ kind: "method", key: method.name }] }
      const record: DeclarationRecord = {
        key,
        citation: { route, fragment: method.anchor },
        evidence: [source, evidence(method.pointer)],
        facts: [
          {
            kind: "rpc-method",
            tag: method.name,
            parameterStructure: method.parameterStructure,
            mode: method.stream ? "stream" : "unary",
            ...(method.streamExtension === undefined
              ? {}
              : { streamExtension: method.streamExtension }),
            wireErrors:
              method.wireErrors === undefined
                ? {
                    state: "unknown",
                    reason:
                      "OpenRPC did not emit literal application error codes and messages for this method.",
                  }
                : { state: "known", value: method.wireErrors },
          },
        ],
      }
      const edges = Array.flatMap(method.slots, (slot): ReadonlyArray<RpcDeclarationEdge> => {
        if (
          !anchors.includes(slot.anchor) ||
          (slot.role === "rpc-error" && slot.structuralType === "never")
        ) {
          return []
        }

        const common: Omit<RpcDeclarationEdge, "slot" | "to"> = {
          from: key,
          role: slot.role,
          direction: slot.role === "rpc-payload" ? "input" : "output",
          citation: { route, fragment: slot.anchor },
          structuralType: slot.structuralType,
          ...(slot.wire === undefined ? {} : { wire: slot.wire }),
          ...(slot.role !== "rpc-error"
            ? {}
            : {
                errorProvenance: method.combinedErrors ? "operation-and-middleware" : "operation",
              }),
          evidence: slot.pointer === undefined ? [source] : [source, evidence(slot.pointer)],
        }

        if (slot.targets.length === 0) {
          return [{ ...common, slot: ["contract"], to: { kind: "inline" } }]
        }

        const targets = Array.map(
          slot.targets,
          ({
            identifier,
            selection,
          }): { readonly subject: string; readonly to: RpcDeclarationEdge["to"] } => {
            const key =
              selection === undefined
                ? undefined
                : Option.getOrUndefined(HashMap.get(selected, selection))

            return key === undefined
              ? {
                  subject: identifier,
                  to: {
                    kind: "unknown",
                    reason: `No selected encoded Schema is established for RPC identifier ${identifier}.`,
                  },
                }
              : { subject: key.name, to: { kind: "selected", key } }
          },
        )
        return Array.map(
          Array.dedupeWith(targets, (left, right) => {
            return left.subject === right.subject && left.to.kind === right.to.kind
          }),
          ({ subject, to }) => {
            return { ...common, slot: ["schema", subject], to }
          },
        )
      })

      return [{ record, edges }]
    })
    const record: DeclarationRecord = {
      key: root,
      citation: { route },
      evidence: [source, evidence("/methods")],
      facts: [],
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
  })

  return {
    records: Array.flatMap(pages, ({ records }) => {
      return records
    }),
    edges: Array.flatMap(pages, ({ edges }) => {
      return edges
    }),
  }
}
