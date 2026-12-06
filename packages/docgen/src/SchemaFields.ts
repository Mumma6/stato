import type { ReferenceField } from "@stato/core"
import type { DeclarationConstraint } from "@stato/core/declaration-catalog"
import { Array, Match, Option } from "effect"
import type * as Representation from "effect/SchemaRepresentation"
import {
  checks,
  children,
  constraintFacts,
  description,
  projectedConstraintFacts,
  references,
  textAnnotation,
} from "./SchemaReflection.js"
import { typeText } from "./SchemaTypeText.js"

type Node = Representation.Representation

export interface InspectedField extends ReferenceField {
  readonly constraintFacts: ReadonlyArray<DeclarationConstraint>
  readonly propertyPath?: ReadonlyArray<string>
}

const anchorPart = (name: string) => {
  return name.replace(/[^a-zA-Z0-9_-]/gu, (character) => {
    return `~${character.codePointAt(0)?.toString(16)}~`
  })
}

export const fields = (
  node: Node,
  section?: string,
  path: ReadonlyArray<string> = [],
  stable = section === undefined,
): ReadonlyArray<InspectedField> => {
  return Match.value(node).pipe(
    Match.tag("Suspend", (node) => {
      return fields(node.thunk, section, path, stable)
    }),
    Match.tag("Union", (node) => {
      return Array.flatMap(node.types, (member, position) => {
        return fields(member, section, [...path, `variant-${position + 1}`], false)
      })
    }),
    Match.tag("Objects", (node) => {
      return Array.flatMap(node.propertySignatures, (property) => {
        const propertyStable = stable && typeof property.name !== "symbol"
        const segments = [...path, String(property.name)]
        const name = segments.join(".")
        const id = Array.map(segments, anchorPart).join(".")
        const constraintFacts = projectedConstraintFacts(property.type)
        const anchor = section === undefined ? `field-${id}` : `field.${anchorPart(section)}.${id}`

        return [
          {
            name,
            anchor,
            ...(propertyStable ? { propertyPath: segments } : {}),
            type: typeText(property.type),
            required: !property.isOptional,
            description:
              Option.getOrUndefined(textAnnotation(property.annotations?.description)) ??
              description(property.type),
            constraintFacts,
            constraints: Array.map(constraintFacts, ({ label }) => {
              return label
            }),
            targets: references(property.type),
          },
          ...fields(property.type, section, segments, propertyStable),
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
        ...(Array.some(constraintFacts(checks(node)), ({ kind }) => {
          return kind === "opaque"
        })
          ? ["Opaque checks are labeled and are not executed or inferred."]
          : []),
        ...Array.flatMap(children(node), limits),
      ]
    }),
  )
}
