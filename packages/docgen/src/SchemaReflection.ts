import { Array, Match, Option, Schema } from "effect"
import type * as Representation from "effect/SchemaRepresentation"

type Node = Representation.Representation

export const textAnnotation = Schema.decodeUnknownOption(Schema.String)

export const annotation = (node: Node) => {
  return Match.value(node).pipe(
    Match.tag("Reference", () => {
      return undefined
    }),
    Match.orElse((node) => {
      return node.annotations
    }),
  )
}

export const checks = (node: Node): ReadonlyArray<Representation.Check> => {
  return Match.value(node).pipe(
    Match.tag("Reference", () => {
      return []
    }),
    Match.orElse((node) => {
      return node.checks
    }),
  )
}

export const constraints = (items: ReadonlyArray<Representation.Check>): ReadonlyArray<string> => {
  return Array.flatMap(items, (check) => {
    return Match.value(check).pipe(
      Match.tagsExhaustive({
        Filter: (check) => {
          return [
            Option.getOrUndefined(textAnnotation(check.annotations?.expected)) ??
              (check.representation
                ? `${check.representation.id}: ${JSON.stringify(check.representation.payload)}`
                : "Opaque check: runtime validation is not executed."),
          ]
        },
        FilterGroup: (check) => {
          return constraints(check.checks)
        },
      }),
    )
  })
}

export const description = (node: Node): string => {
  return (
    Option.getOrUndefined(textAnnotation(annotation(node)?.description)) ??
    Array.findFirst(checks(node), (check) => {
      return check.annotations?.description !== undefined
    }).pipe(
      Option.flatMap((check) => {
        return textAnnotation(check.annotations?.description)
      }),
      Option.getOrElse(() => {
        return ""
      }),
    )
  )
}

export const children = (node: Node): ReadonlyArray<Node> => {
  return Match.value(node).pipe(
    Match.tagsExhaustive({
      Declaration: (node) => {
        return node.typeParameters
      },
      Reference: () => {
        return []
      },
      Suspend: (node) => {
        return [node.thunk]
      },
      Objects: (node) => {
        return [
          ...Array.map(node.propertySignatures, (property) => {
            return property.type
          }),
          ...Array.flatMap(node.indexSignatures, (signature) => {
            return [signature.parameter, signature.type]
          }),
        ]
      },
      Arrays: (node) => {
        return [
          ...Array.map(node.elements, (element) => {
            return element.type
          }),
          ...node.rest,
        ]
      },
      Union: (node) => {
        return node.types
      },
      TemplateLiteral: (node) => {
        return node.parts
      },
      String: (node) => {
        return node.content?.schema ? [node.content.schema] : []
      },
      Null: () => {
        return []
      },
      Undefined: () => {
        return []
      },
      Void: () => {
        return []
      },
      Never: () => {
        return []
      },
      Unknown: () => {
        return []
      },
      Any: () => {
        return []
      },
      Number: () => {
        return []
      },
      Boolean: () => {
        return []
      },
      BigInt: () => {
        return []
      },
      Symbol: () => {
        return []
      },
      Literal: () => {
        return []
      },
      UniqueSymbol: () => {
        return []
      },
      ObjectKeyword: () => {
        return []
      },
      Enum: () => {
        return []
      },
    }),
  )
}

export const references = (node: Node): ReadonlyArray<string> => {
  return Match.value(node).pipe(
    Match.tag("Reference", (node) => {
      return [node.$ref]
    }),
    Match.orElse((node) => {
      return Array.dedupe(Array.flatMap(children(node), references))
    }),
  )
}
