import { PageMetadata, ReferenceSources } from "@stato/core"
import { Schema } from "effect"
import { Command } from "effect/cli"

export const CliDefinition = Schema.Struct({
  ...PageMetadata.fields,
  name: Schema.Trim.check(Schema.isNonEmpty()),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
  command: Schema.declare<Command.Command.Any>(Command.isCommand),
  referenceSources: Schema.optionalKey(ReferenceSources),
})
