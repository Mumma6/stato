import type { DeclarationConstraint } from "@stato/core/declaration-catalog"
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

export const constraintFacts = (
  items: ReadonlyArray<Representation.Check>,
): ReadonlyArray<DeclarationConstraint> => {
  return Array.flatMap(items, (check) => {
    return Match.value(check).pipe(
      Match.tagsExhaustive({
        Filter: (check): ReadonlyArray<DeclarationConstraint> => {
          return [
            {
              kind: check.representation ? "structural" : "opaque",
              label:
                Option.getOrUndefined(textAnnotation(check.annotations?.expected)) ??
                (check.representation
                  ? `${check.representation.id}: ${JSON.stringify(check.representation.payload)}`
                  : "Opaque check: runtime validation is not executed."),
            },
          ]
        },
        FilterGroup: (check) => {
          return constraintFacts(check.checks)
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

interface Child {
  readonly label: string
  readonly node: Node
}

const labeledChildren = (node: Node, includeFields: boolean): ReadonlyArray<Child> => {
  return Match.value(node).pipe(
    Match.tag("Declaration", (node) => {
      return Array.map(node.typeParameters, (node, i) => {
        return { label: `type parameter ${i + 1}`, node }
      })
    }),
    Match.tag("Suspend", (node) => {
      return [{ label: "", node: node.thunk }]
    }),
    Match.tag("Objects", (node) => {
      return [
        ...(includeFields
          ? Array.map(node.propertySignatures, (property) => {
              return { label: String(property.name), node: property.type }
            })
          : []),
        ...Array.flatMap(node.indexSignatures, (signature, i) => {
          return [
            { label: `index ${i + 1} key`, node: signature.parameter },
            { label: `index ${i + 1} value`, node: signature.type },
          ]
        }),
      ]
    }),
    Match.tag("Arrays", (node) => {
      return [
        ...Array.map(node.elements, (element, i) => {
          return { label: `[${i}]`, node: element.type }
        }),
        ...Array.map(node.rest, (member, i) => {
          if (i > 0) {
            return { label: `trailing element ${i}`, node: member }
          }

          const tuple = node.elements.length > 0 || node.rest.length > 1

          return { label: tuple ? "each rest item" : "each item", node: member }
        }),
      ]
    }),
    Match.tag("Union", (node) => {
      return Array.map(node.types, (node, i) => {
        return { label: `alternative ${i + 1}`, node }
      })
    }),
    Match.tag("TemplateLiteral", (node) => {
      return Array.map(node.parts, (node, i) => {
        return { label: `part ${i + 1}`, node }
      })
    }),
    Match.tag("String", (node) => {
      return node.content?.schema ? [{ label: "content", node: node.content.schema }] : []
    }),
    Match.tag(
      "Reference",
      "Null",
      "Undefined",
      "Void",
      "Never",
      "Unknown",
      "Any",
      "Number",
      "Boolean",
      "BigInt",
      "Symbol",
      "Literal",
      "UniqueSymbol",
      "ObjectKeyword",
      "Enum",
      () => {
        return []
      },
    ),
    Match.exhaustive,
  )
}

export const children = (node: Node) => {
  return Array.map(labeledChildren(node, true), (child) => {
    return child.node
  })
}

/** Object properties have their own field rows. Within containers, qualify each check by its path. */
export const projectedConstraintFacts = (
  node: Node,
  path = "",
): ReadonlyArray<DeclarationConstraint> => {
  return [
    ...Array.map(constraintFacts(checks(node)), (check) => {
      return path ? { ...check, label: `${path}: ${check.label}` } : check
    }),
    ...Array.flatMap(labeledChildren(node, path !== ""), (child) => {
      const next = [path, child.label].filter(Boolean).join(" → ")

      return projectedConstraintFacts(child.node, next)
    }),
  ]
}

export const projectedConstraints = (node: Node): ReadonlyArray<string> => {
  return Array.map(projectedConstraintFacts(node), ({ label }) => {
    return label
  })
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
