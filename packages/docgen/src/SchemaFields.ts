import type { ReferenceField } from "@stato/core"
import { Array, Match, Option } from "effect"
import type * as Representation from "effect/SchemaRepresentation"
import {
  checks,
  children,
  constraints,
  description,
  projectedConstraints,
  references,
  textAnnotation,
} from "./SchemaReflection.js"
import { typeText } from "./SchemaTypeText.js"

type Node = Representation.Representation

export const fields = (node: Node, prefix = ""): ReadonlyArray<ReferenceField> => {
  return Match.value(node).pipe(
    Match.tag("Suspend", (node) => {
      return fields(node.thunk, prefix)
    }),
    Match.tag("Objects", (node) => {
      return Array.flatMap(node.propertySignatures, (property) => {
        const name = `${prefix}${String(property.name)}`

        return [
          {
            name,
            type: typeText(property.type),
            required: !property.isOptional,
            description:
              Option.getOrUndefined(textAnnotation(property.annotations?.description)) ??
              description(property.type),
            constraints: projectedConstraints(property.type),
            targets: references(property.type),
          },
          ...fields(property.type, `${name}.`),
        ]
      })
    }),
    Match.orElse(() => {
      return []
    }),
  )
}

export const limits = (node: Node): ReadonlyArray<string> => {
  return Match.value(node).pipe(
    Match.tag("Declaration", () => {
      return [
        "Opaque declarations describe a runtime type; their validation and decoding behavior is not inferred.",
      ]
    }),
    Match.orElse((node) => {
      return [
        ...(Array.some(constraints(checks(node)), (text) => {
          return text.startsWith("Opaque check")
        })
          ? ["Opaque checks are labeled and are not executed or inferred."]
          : []),
        ...Array.flatMap(children(node), limits),
      ]
    }),
  )
}
