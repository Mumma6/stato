import { Array, Match, Option, Order, Schema } from "effect"

export const pointerSegment = (key: string) => {
  return key.replaceAll("~", "~0").replaceAll("/", "~1")
}

export const atPointer = (document: Schema.JsonObject, pointer: string) => {
  if (pointer === "") {
    return document
  }

  return Array.reduce<string, Schema.Json | undefined>(
    pointer.slice(1).split("/"),
    document,
    (value, segment) => {
      const key = segment.replaceAll("~1", "/").replaceAll("~0", "~")
      if (isArray(value) && /^(?:0|[1-9]\d*)$/u.test(key)) {
        return value[Number(key)]
      }
      if (Schema.is(Schema.JsonObject)(value) && Object.hasOwn(value, key)) {
        return value[key]
      }

      return undefined
    },
  )
}

export interface WireLocation {
  readonly path: string
  readonly pointer: string
}

type Direction = "narrower" | "wider" | "different"
export type WireRule =
  | {
      readonly rule: string
      readonly effect: Direction
      readonly before: WireLocation
      readonly after: WireLocation
    }
  | {
      readonly rule: "unsupported-wire-shape"
      readonly effect: "unknown"
      readonly reason: string
      readonly before: WireLocation
      readonly after: WireLocation
    }

type Primitive = "string" | "number" | "integer" | "boolean" | "null"
interface Context {
  readonly value: Schema.Json | undefined
  readonly artifact: Schema.JsonObject
  readonly location: WireLocation
  readonly references: ReadonlyArray<string>
}

const AnnotationKeys = new Set([
  "title",
  "description",
  "example",
  "examples",
  "deprecated",
  "$comment",
])
const isObject = Schema.is(Schema.JsonObject)
const isArray = Schema.is(Schema.Array(Schema.Json))
const stringSet = Schema.decodeUnknownOption(Schema.Array(Schema.String))
const isPrimitive = Schema.is(Schema.Literals(["string", "number", "integer", "boolean", "null"]))
const isFiniteNumber = Schema.is(Schema.Finite)

export const structuralJson = (value: Schema.Json): Schema.Json => {
  if (isArray(value)) {
    return Array.map(value, structuralJson)
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Array.map(Array.sort(Object.keys(value), Order.String), (key) => {
        return [key, structuralJson(value[key] ?? null)]
      }),
    )
  }

  return value
}

const unknown = (before: Context, after: Context, reason: string): WireRule => {
  return {
    rule: "unsupported-wire-shape",
    effect: "unknown",
    before: before.location,
    after: after.location,
    reason,
  }
}

const compare = (
  rule: string,
  effect: Direction,
  before: WireLocation,
  after: WireLocation,
): WireRule => {
  return { rule, effect, before, after }
}

const at = (location: WireLocation, segment: string): WireLocation => {
  return { ...location, pointer: `${location.pointer}/${segment}` }
}

const follow = (context: Context): Context | string => {
  const { value } = context
  if (!isObject(value) || !Object.hasOwn(value, "$ref")) {
    return context
  }
  if (
    typeof value.$ref !== "string" ||
    !/^#\/components\/schemas\/(?:[^/~]|~[01])+$/u.test(value.$ref) ||
    Object.keys(value).some((key) => {
      return key !== "$ref" && !AnnotationKeys.has(key)
    })
  ) {
    return "Only standalone local component references are supported."
  }

  const pointer = value.$ref.slice(1)
  if (context.references.includes(pointer)) {
    return "Recursive component references require review."
  }

  return {
    ...context,
    value: atPointer(context.artifact, pointer),
    location: { ...context.location, pointer },
    references: [...context.references, pointer],
  }
}

const boundsFor = (type: Primitive): ReadonlyArray<string> => {
  return Match.value(type).pipe(
    Match.when("string", () => {
      return ["minLength", "maxLength"]
    }),
    Match.when(Match.is("number", "integer"), () => {
      return ["minimum", "maximum"]
    }),
    Match.orElse(() => {
      return []
    }),
  )
}

const supports = (schema: Schema.JsonObject, keys: ReadonlyArray<string>) => {
  return !Object.keys(schema).some((key) => {
    return key !== "type" && !keys.includes(key) && !AnnotationKeys.has(key)
  })
}

const validBound = (value: Schema.Json | undefined, type: Primitive) => {
  return (
    value === undefined ||
    (isFiniteNumber(value) && (type !== "string" || (Number.isSafeInteger(value) && value >= 0)))
  )
}

export const compareWireSchema = (
  before: Context,
  after: Context,
  depth = 0,
): ReadonlyArray<WireRule> => {
  if (depth >= 32) {
    return [unknown(before, after, "The wire schema exceeds the comparison depth.")]
  }

  const old = follow(before)
  const next = follow(after)
  if (typeof old === "string" || typeof next === "string") {
    return [unknown(before, after, typeof old === "string" ? old : String(next))]
  }
  if (old !== before || next !== after) {
    return compareWireSchema(old, next, depth + 1)
  }

  const left = old.value
  const right = next.value
  if (!isObject(left) || !isObject(right)) {
    return [unknown(old, next, "The matched slot has no supported JSON Schema.")]
  }

  if (left.type === "object" && right.type === "object") {
    const readObject = (value: Schema.JsonObject) => {
      const { properties = {}, required: input = [], additionalProperties = true } = value
      const required = Option.getOrUndefined(stringSet(input))
      return supports(value, ["properties", "required", "additionalProperties"]) &&
        isObject(properties) &&
        required !== undefined &&
        typeof additionalProperties === "boolean" &&
        required.every((key) => {
          return Object.hasOwn(properties, key)
        })
        ? { properties, required, additionalProperties }
        : undefined
    }
    const a = readObject(left)
    const b = readObject(right)
    if (!a || !b || a.additionalProperties !== b.additionalProperties) {
      return [
        unknown(
          old,
          next,
          "Object rules outside matching properties and requiredness need review.",
        ),
      ]
    }

    const keys: ReadonlyArray<string> = Array.fromIterable<string>(
      new Set(Object.keys(a.properties).concat(Object.keys(b.properties))),
    )

    return Array.flatMap(Array.sort(keys, Order.String), (key: string): ReadonlyArray<WireRule> => {
      const part = `properties/${pointerSegment(key)}`
      const aField = { ...old, location: at(old.location, part), value: a.properties[key] }
      const bField = { ...next, location: at(next.location, part), value: b.properties[key] }
      if (!Object.hasOwn(a.properties, key) || !Object.hasOwn(b.properties, key)) {
        return [unknown(aField, bField, "Added or removed object properties need review.")]
      }
      const requiredBefore = a.required.includes(key)
      const requiredAfter = b.required.includes(key)
      return [
        ...(requiredBefore === requiredAfter
          ? []
          : [
              compare(
                "property-requiredness",
                requiredAfter ? "narrower" : "wider",
                aField.location,
                bField.location,
              ),
            ]),
        ...compareWireSchema(aField, bField, depth + 1),
      ]
    })
  }

  if (!isPrimitive(left.type) || !isPrimitive(right.type)) {
    return [
      unknown(old, next, "Only simple primitive and fixed-property object schemas are supported."),
    ]
  }
  const aBounds = boundsFor(left.type)
  const bBounds = boundsFor(right.type)
  if (!supports(left, aBounds) || !supports(right, bBounds)) {
    return [
      unknown(old, next, "The schema uses keywords outside the supported type and bound rules."),
    ]
  }
  const exactBounds = (
    schema: Schema.JsonObject,
    type: Primitive,
    bounds: ReadonlyArray<string>,
  ) => {
    const [minKey, maxKey] = bounds
    const minimum = minKey === undefined ? undefined : schema[minKey]
    const maximum = maxKey === undefined ? undefined : schema[maxKey]
    if (!validBound(minimum, type) || !validBound(maximum, type)) {
      return undefined
    }

    const lower =
      typeof minimum !== "number"
        ? type === "string"
          ? 0
          : -Infinity
        : type === "integer"
          ? Math.ceil(minimum)
          : minimum
    const upper =
      typeof maximum !== "number" ? Infinity : type === "integer" ? Math.floor(maximum) : maximum
    return lower <= upper ? { lower, upper } : undefined
  }

  const a = exactBounds(left, left.type, aBounds)
  const b = exactBounds(right, right.type, bBounds)
  if (a === undefined || b === undefined) {
    return [unknown(old, next, "Invalid or empty schema bounds require review.")]
  }

  if (left.type !== right.type) {
    const aNumeric = left.type === "number" || left.type === "integer"
    const bNumeric = right.type === "number" || right.type === "integer"
    if (
      aNumeric &&
      bNumeric &&
      aBounds.some((key) => {
        return left[key] !== undefined || right[key] !== undefined
      })
    ) {
      return [unknown(old, next, "Numeric type changes with bounds require review.")]
    }

    const effect =
      aNumeric && bNumeric ? (left.type === "number" ? "narrower" : "wider") : "different"

    return [compare("primitive-type", effect, old.location, next.location)]
  }

  const [minKey, maxKey] = aBounds
  return [
    ...(minKey === undefined || a.lower === b.lower
      ? []
      : [compare(minKey, b.lower > a.lower ? "narrower" : "wider", old.location, next.location)]),
    ...(maxKey === undefined || a.upper === b.upper
      ? []
      : [compare(maxKey, b.upper < a.upper ? "narrower" : "wider", old.location, next.location)]),
  ]
}
