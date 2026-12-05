import type { HttpApiWireReading } from "@stato/core"
import { Array, HashMap, Option, Predicate, Record, Schema } from "effect"

type ComponentAnchors = HashMap.HashMap<string, string>

const strings = Schema.is(Schema.Array(Schema.String))
const primitives = ["boolean", "number", "integer", "null"] as const

const onlyKeys = (schema: Readonly<Record<string, unknown>>, allowed: ReadonlyArray<string>) => {
  return Object.keys(schema).every((key) => {
    return key === "description" || key === "title" || allowed.includes(key)
  })
}

/** Only summarize shapes for which the displayed facts account for the wire constraints. */
const simpleType = (schema: unknown, anchors: ComponentAnchors): HttpApiWireReading | undefined => {
  if (!Predicate.isReadonlyObject(schema)) {
    return undefined
  }

  if (typeof schema.$ref === "string" && onlyKeys(schema, ["$ref"])) {
    const prefix = "#/components/schemas/"
    if (!schema.$ref.startsWith(prefix)) {
      return undefined
    }

    const name = schema.$ref.slice(prefix.length).replace(/~1/g, "/").replace(/~0/g, "~")
    const anchor = HashMap.get(anchors, name)
    return Option.isSome(anchor) ? { label: name, target: `#${anchor.value}` } : undefined
  }

  if (
    schema.type === "string" &&
    onlyKeys(schema, ["type", "enum"]) &&
    strings(schema.enum) &&
    schema.enum.length > 0
  ) {
    return {
      label: schema.enum
        .map((value) => {
          return JSON.stringify(value)
        })
        .join(" | "),
    }
  }

  if (schema.type === "string" && onlyKeys(schema, ["type", "minLength", "maxLength"])) {
    const bounds = [schema.minLength, schema.maxLength]
    if (
      !bounds.every((value) => {
        return (
          value === undefined ||
          (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
        )
      })
    ) {
      return undefined
    }

    return {
      label: [
        "string",
        ...(schema.minLength === undefined
          ? []
          : [
              `at least ${schema.minLength} Unicode code point${schema.minLength === 1 ? "" : "s"}`,
            ]),
        ...(schema.maxLength === undefined
          ? []
          : [`at most ${schema.maxLength} Unicode code point${schema.maxLength === 1 ? "" : "s"}`]),
      ].join(" · "),
    }
  }

  const primitive = primitives.find((type) => {
    return type === schema.type
  })
  return primitive && onlyKeys(schema, ["type"]) ? { label: primitive } : undefined
}

const valueType = (schema: unknown, anchors: ComponentAnchors) => {
  if (
    Predicate.isReadonlyObject(schema) &&
    schema.type === "array" &&
    onlyKeys(schema, ["type", "items"])
  ) {
    const item = simpleType(schema.items, anchors)
    return item ? { ...item, label: `Array of ${item.label}` } : undefined
  }

  return simpleType(schema, anchors)
}

export const wireReading = (
  schema: unknown,
  anchors: ComponentAnchors,
): HttpApiWireReading | undefined => {
  if (!Predicate.isReadonlyObject(schema) || schema.type !== "object") {
    return valueType(schema, anchors)
  }

  if (
    !onlyKeys(schema, ["type", "properties", "required", "additionalProperties"]) ||
    !Predicate.isReadonlyObject(schema.properties) ||
    (schema.additionalProperties !== undefined && typeof schema.additionalProperties !== "boolean")
  ) {
    return undefined
  }

  const properties = schema.properties
  const required = schema.required === undefined ? [] : schema.required
  if (
    !strings(required) ||
    !required.every((name) => {
      return Object.hasOwn(properties, name)
    })
  ) {
    return undefined
  }

  const fields = Array.map(Record.toEntries(properties), ([name, property]) => {
    const type = valueType(property, anchors)
    if (!type) {
      return Option.none()
    }

    return Option.some({
      name,
      type,
      required: required.includes(name),
      description:
        Predicate.hasProperty(property, "description") && typeof property.description === "string"
          ? property.description
          : "",
    })
  })

  return Option.getOrUndefined(
    Option.map(Option.all(fields), (fields) => {
      return {
        label:
          schema.additionalProperties === false
            ? "Object · additional fields forbidden"
            : "Object · additional fields allowed",
        fields,
      }
    }),
  )
}
