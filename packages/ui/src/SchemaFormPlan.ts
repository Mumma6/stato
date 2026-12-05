import { Array, Match, Option, Predicate, Schema } from "effect"
import type * as Representation from "effect/SchemaRepresentation"
import { SchemaFormField } from "./SchemaFormModel.js"

/** UI projection of the official encoded representation, with bounded recursive expansion. */
export const schemaFormPlan = (schema: Schema.Top): ReadonlyArray<SchemaFormField> => {
  const document = Schema.toRepresentation(schema)
  const walk = (
    node: Representation.Representation,
    path: ReadonlyArray<string>,
    optional: boolean,
    depth: number,
    fieldDescription: unknown = undefined,
  ): ReadonlyArray<SchemaFormField> => {
    const field = (
      kind: SchemaFormField["kind"],
      choices: ReadonlyArray<string> = [],
      limitation = "",
    ) => {
      const checkDescription =
        node._tag === "Reference"
          ? undefined
          : Option.getOrUndefined(
              Array.findFirst(node.checks, (check) => {
                return Predicate.isString(check.annotations?.description)
              }),
            )?.annotations?.description
      const description =
        fieldDescription ??
        (node._tag === "Reference" ? undefined : node.annotations?.description) ??
        checkDescription

      return new SchemaFormField({
        path,
        label: Option.getOrElse(Array.last(path), () => {
          return "Value"
        }),
        description: Predicate.isString(description) ? description : "",
        optional,
        kind,
        choices,
        limitation,
      })
    }
    const fallback = () => {
      return [
        field(
          "json",
          [],
          `${node._tag} uses a JSON editor. Validation still uses the original Schema.`,
        ),
      ]
    }

    if (depth > 8) {
      return [field("json", [], "Deep or recursive data uses a JSON editor.")]
    }

    return Match.value(node).pipe(
      Match.tagsExhaustive({
        Reference: (node) => {
          return Option.match(Option.fromUndefinedOr(document.references[node.$ref]), {
            onNone: fallback,
            onSome: (target) => {
              return walk(target, path, optional, depth + 1, fieldDescription)
            },
          })
        },
        Suspend: (node) => {
          return walk(node.thunk, path, optional, depth + 1, fieldDescription)
        },
        Objects: (node) => {
          if (
            node.indexSignatures.length > 0 ||
            Array.some(node.propertySignatures, (property) => {
              return !Predicate.isString(property.name)
            })
          ) {
            return fallback()
          }

          return [
            field("object"),
            ...Array.flatMap(node.propertySignatures, (property) => {
              return walk(
                property.type,
                [...path, String(property.name)],
                property.isOptional,
                depth + 1,
                property.annotations?.description,
              )
            }),
          ]
        },
        String: () => {
          return [field("string")]
        },
        Number: () => {
          return [field("number")]
        },
        Boolean: () => {
          return [field("boolean")]
        },
        Literal: (node) => {
          return typeof node.literal === "bigint"
            ? fallback()
            : [field("choice", [JSON.stringify(node.literal)])]
        },
        Null: () => {
          return [field("choice", ["null"])]
        },
        Union: (node) => {
          const choices = Array.flatMap(node.types, (member) => {
            return member._tag === "Literal" && typeof member.literal !== "bigint"
              ? [JSON.stringify(member.literal)]
              : member._tag === "Null"
                ? ["null"]
                : []
          })

          return choices.length === node.types.length ? [field("choice", choices)] : fallback()
        },
        Declaration: fallback,
        Arrays: fallback,
        Undefined: fallback,
        Void: fallback,
        Never: fallback,
        Unknown: fallback,
        Any: fallback,
        BigInt: fallback,
        Symbol: fallback,
        UniqueSymbol: fallback,
        ObjectKeyword: fallback,
        Enum: fallback,
        TemplateLiteral: fallback,
      }),
    )
  }

  return walk(document.representation, [], false, 0)
}
