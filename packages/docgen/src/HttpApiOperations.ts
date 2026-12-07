import { Array, Option, Order, Predicate, Record } from "effect"
import { operationPointer, pathItemPointer } from "./HttpApiCatalog.js"
import { HttpApiReferenceError } from "./HttpApiDefinition.js"
import {
  standardMethods,
  type WireOperation,
  type WirePathItem,
  type WireSpec,
} from "./OpenApiReadingSpec.js"

export const httpApiOperations = (spec: WireSpec, source: string) => {
  const operations: ReadonlyArray<{
    readonly method: string
    readonly path: string
    readonly operation: WireOperation & {
      readonly parameters: NonNullable<WireOperation["parameters"]>
    }
    readonly pointer: string
    readonly parameterPointers: ReadonlyArray<string>
  }> = Array.flatMap(
    Array.sort(
      Record.toEntries(spec.paths),
      Order.mapInput(Order.String, ([path]: readonly [string, WirePathItem]) => {
        return path
      }),
    ),
    ([path, item]: readonly [string, WirePathItem]) => {
      if (item.$ref) {
        throw new HttpApiReferenceError({
          source,
          cause: "Path-item references are not supported by this reading projection.",
        })
      }

      const additional: Readonly<Record<string, WireOperation | undefined>> =
        item["x-oai-additionalOperations"] ?? {}

      const project = (method: string, operation: WireOperation, isAdditional = false) => {
        const local = operation.parameters ?? []
        const inherited = item.parameters ?? []

        if (
          Array.some([...inherited, ...local], (parameter) => {
            return Predicate.hasProperty(parameter, "$ref")
          })
        ) {
          throw new HttpApiReferenceError({
            source,
            cause: `Parameter references on ${method} ${path} are not supported by this reading projection.`,
          })
        }

        const pointer = operationPointer(path, method, isAdditional)
        const inheritedEntries = Array.flatMap(inherited, (parameter, index) => {
          return Array.some(local, (override) => {
            return override.name === parameter.name && override.in === parameter.in
          })
            ? []
            : [{ parameter, pointer: `${pathItemPointer(path)}/parameters/${index}` }]
        })
        const effective = [
          ...inheritedEntries,
          ...Array.map(local, (parameter, index) => {
            return { parameter, pointer: `${pointer}/parameters/${index}` }
          }),
        ]

        return {
          method,
          path,
          pointer,
          parameterPointers: Array.map(effective, ({ pointer }) => {
            return pointer
          }),
          operation: {
            ...operation,
            security: operation.security ?? spec.security ?? [],
            parameters: Array.map(effective, ({ parameter }) => {
              return parameter
            }),
          },
        }
      }

      return [
        ...Array.getSomes(
          Array.map(standardMethods, (method) => {
            return Option.map(Option.fromUndefinedOr(item[method]), (operation) => {
              return project(method.toUpperCase(), operation)
            })
          }),
        ),
        ...Array.getSomes(
          Array.map(Record.toEntries(additional), ([method, operation]) => {
            return Option.map(Option.fromUndefinedOr(operation), (operation) => {
              return project(method, operation, true)
            })
          }),
        ),
      ]
    },
  )

  return operations
}
