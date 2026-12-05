import { Array, Match, Option } from "effect"
import type * as Representation from "effect/SchemaRepresentation"
import { textAnnotation } from "./SchemaReflection.js"

type Node = Representation.Representation

export const typeText = (node: Node): string => {
  return Match.value(node).pipe(
    Match.tagsExhaustive({
      Null: () => {
        return "null"
      },
      Undefined: () => {
        return "undefined"
      },
      Void: () => {
        return "void"
      },
      Never: () => {
        return "never"
      },
      Unknown: () => {
        return "unknown"
      },
      Any: () => {
        return "any"
      },
      String: () => {
        return "string"
      },
      Number: () => {
        return "number"
      },
      Boolean: () => {
        return "boolean"
      },
      BigInt: () => {
        return "bigint"
      },
      Symbol: () => {
        return "symbol"
      },
      ObjectKeyword: () => {
        return "object"
      },
      Literal: (node) => {
        return typeof node.literal === "bigint" ? `${node.literal}n` : JSON.stringify(node.literal)
      },
      UniqueSymbol: (node) => {
        return String(node.symbol)
      },
      Reference: (node) => {
        return node.$ref
      },
      Suspend: (node) => {
        return typeText(node.thunk)
      },
      Declaration: (node) => {
        return `${Option.getOrUndefined(textAnnotation(node.annotations?.title)) ?? "Opaque declaration"}${node.typeParameters.length ? `<${Array.join(Array.map(node.typeParameters, typeText), ", ")}>` : ""}`
      },
      Enum: (node) => {
        return Array.join(
          Array.map(node.enums, ([, value]) => {
            return JSON.stringify(value)
          }),
          " | ",
        )
      },
      TemplateLiteral: (node) => {
        return `template(${Array.join(Array.map(node.parts, typeText), ", ")})`
      },
      Union: (node) => {
        return Array.join(Array.map(node.types, typeText), " | ")
      },
      Arrays: (node) => {
        return node.elements.length === 0 && node.rest.length === 1
          ? `ReadonlyArray<${typeText(Option.getOrThrow(Array.head(node.rest)))}>`
          : `[${Array.join(
              [
                ...Array.map(node.elements, (element) => {
                  return `${typeText(element.type)}${element.isOptional ? "?" : ""}`
                }),
                ...Array.map(node.rest, (rest, index) => {
                  return index === 0 ? `...(${typeText(rest)})[]` : typeText(rest)
                }),
              ],
              ", ",
            )}]`
      },
      Objects: (node) => {
        return `{ ${Array.join(
          [
            ...Array.map(node.propertySignatures, (property) => {
              return `${String(property.name)}${property.isOptional ? "?" : ""}: ${typeText(property.type)}`
            }),
            ...Array.map(node.indexSignatures, (signature) => {
              return `[key: ${typeText(signature.parameter)}]: ${typeText(signature.type)}`
            }),
          ],
          "; ",
        )} }`
      },
    }),
  )
}
