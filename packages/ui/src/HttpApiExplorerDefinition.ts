import { type Effect, Option, Predicate, Schema } from "effect"
import type { HttpClient } from "effect/http"
import { type HttpApiRequestResult, HttpApiTarget } from "./HttpApiExplorerModel.js"

import { runHttpApiRequest } from "./HttpApiRequest.js"
import { type SchemaExplorerDefinition, schemaExplorer } from "./SchemaFormDefinition.js"

export { HttpApiRequestResult } from "./HttpApiExplorerModel.js"

export interface HttpApiExplorerDefinition {
  readonly target: string
  readonly input: SchemaExplorerDefinition
  readonly run: (input: unknown) => Effect.Effect<HttpApiRequestResult>
}

/** Select an existing input Schema and an official typed client call. Nothing executes here. */
export const httpApiExplorer = <S extends Schema.Top & Schema.ConstraintDecoder<unknown>>(options: {
  readonly target: string
  readonly input: S
  readonly execute: (input: S["Type"]) => Effect.Effect<Schema.Json, unknown, HttpClient.HttpClient>
}): HttpApiExplorerDefinition => {
  const target = Schema.decodeUnknownSync(HttpApiTarget)(options.target).href.replace(/\/$/, "")

  return {
    target,
    input: schemaExplorer(options.input),
    run: (input) => {
      return runHttpApiRequest(
        target,
        Schema.decodeUnknownEffect(options.input)(input),
        options.execute,
      )
    },
  }
}

const isDefinition = (value: unknown): value is HttpApiExplorerDefinition => {
  return (
    Predicate.hasProperty(value, "target") &&
    Predicate.isString(value.target) &&
    Option.isSome(Schema.decodeUnknownOption(HttpApiTarget)(value.target)) &&
    Predicate.hasProperty(value, "input") &&
    Predicate.hasProperty(value.input, "schema") &&
    Schema.isSchema(value.input.schema) &&
    Predicate.hasProperty(value, "run") &&
    Predicate.isFunction(value.run)
  )
}

export const HttpApiExplorerDefinitions = Schema.Record(
  Schema.String.check(Schema.isPattern(/^http-api:[^\s?#]+$/)),
  Schema.Record(Schema.String, Schema.declare(isDefinition)),
)

export type HttpApiExplorerDefinitions = typeof HttpApiExplorerDefinitions.Type
