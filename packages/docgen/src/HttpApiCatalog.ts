import type { OpenApiEvidence } from "@stato/core/declaration-catalog"
import { Array, Context, Option, Predicate, Record } from "effect"
import type { HttpApi } from "effect/http-api"
import { OpenApi } from "effect/http-api"
import { json } from "./HttpApiWire.js"
import type { WireOperation } from "./OpenApiReadingSpec.js"

const pointerSegment = (text: string) => {
  return text.replaceAll("~", "~0").replaceAll("/", "~1")
}

export const pathItemPointer = (path: string) => {
  return `/paths/${pointerSegment(path)}`
}

export const operationPointer = (path: string, method: string, additional: boolean) => {
  return `${pathItemPointer(path)}${additional ? "/x-oai-additionalOperations" : ""}/${pointerSegment(additional ? method : method.toLowerCase())}`
}

export const openApiOrigin = (api: HttpApi.Top): OpenApiEvidence["origin"] => {
  const annotations = [
    api.annotations,
    ...Array.flatMap(Record.values(api.groups), (group) => {
      return [
        group.annotations,
        ...Array.map(Record.values(group.endpoints), (endpoint) => {
          return endpoint.annotations
        }),
      ]
    }),
  ]
  const override = Array.some(annotations, (annotations) => {
    return Option.isSome(Context.getOption(annotations, OpenApi.Override))
  })
  const transform = Array.some(annotations, (annotations) => {
    return Option.isSome(Context.getOption(annotations, OpenApi.Transform))
  })

  return override
    ? transform
      ? "override-and-transform"
      : "override"
    : transform
      ? "transform"
      : "generated"
}

export interface WireSlot {
  readonly role: "http-request" | "http-response" | "http-error"
  readonly direction: "input" | "output"
  readonly slot: ReadonlyArray<string>
  readonly pointer: string
  readonly wire: string
  readonly required?: boolean
  readonly target?: string
  readonly component?: string
}

export const wireSlots = (
  operation: WireOperation,
  pointer: string,
  parameterPointers: ReadonlyArray<string>,
  selectedSchema: (identifier: string) => string | undefined,
): ReadonlyArray<WireSlot> => {
  const targetFor = (schema: unknown) => {
    if (
      !Predicate.isReadonlyObject(schema) ||
      Object.keys(schema).length !== 1 ||
      typeof schema.$ref !== "string" ||
      !schema.$ref.startsWith("#/components/schemas/")
    ) {
      return {}
    }

    const identifier = schema.$ref
      .slice("#/components/schemas/".length)
      .replaceAll("~1", "/")
      .replaceAll("~0", "~")
    const target = selectedSchema(identifier)

    return target === undefined ? { component: identifier } : { component: identifier, target }
  }

  return [
    ...Array.map(operation.parameters ?? [], (parameter, index): WireSlot => {
      return {
        role: "http-request",
        direction: "input",
        slot: ["parameter", parameter.in, parameter.name],
        pointer: parameterPointers[index] ?? pointer,
        wire: json(parameter.schema),
        required: parameter.required ?? false,
        ...targetFor(parameter.schema),
      }
    }),
    ...Array.map(
      Record.toEntries(operation.requestBody?.content ?? {}),
      ([contentType, body]): WireSlot => {
        return {
          role: "http-request",
          direction: "input",
          slot: ["body", contentType],
          pointer: `${pointer}/requestBody/content/${pointerSegment(contentType)}`,
          wire: json(body),
          required: operation.requestBody?.required ?? false,
          ...targetFor(body.schema),
        }
      },
    ),
    ...Array.flatMap(
      Record.toEntries(operation.responses),
      ([status, response]): ReadonlyArray<WireSlot> => {
        const role = /^[45](?:\d{2}|XX)$/u.test(status) ? "http-error" : "http-response"
        const responsePointer = `${pointer}/responses/${pointerSegment(status)}`
        const content = Record.toEntries(response.content ?? {})

        if (content.length === 0) {
          return [
            {
              role,
              direction: "output",
              slot: [status],
              pointer: responsePointer,
              wire: json(response),
            },
          ]
        }

        return Array.map(content, ([contentType, body]): WireSlot => {
          return {
            role,
            direction: "output",
            slot: [status, contentType],
            pointer: `${responsePointer}/content/${pointerSegment(contentType)}`,
            wire: json(body),
            ...targetFor(body.schema),
          }
        })
      },
    ),
  ]
}
