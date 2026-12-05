import { Schema } from "effect"
import { ReferenceContent } from "./Reference.js"

export class RpcContract extends Schema.Class<RpcContract>("RpcContract")({
  id: Schema.String,
  label: Schema.String,
  reading: ReferenceContent,
}) {}

export class RpcMethod extends Schema.Class<RpcMethod>("RpcMethod")({
  id: Schema.String,
  name: Schema.String,
  summary: Schema.String,
  description: Schema.String,
  deprecated: Schema.Boolean,
  parameterStructure: Schema.String,
  wire: Schema.String,
  contracts: Schema.Array(RpcContract),
  links: Schema.Array(Schema.Struct({ label: Schema.String, target: Schema.String })),
}) {}

export class RpcContent extends Schema.Class<RpcContent>("RpcContent")({
  version: Schema.String,
  download: Schema.String,
  guide: Schema.optionalKey(Schema.String),
  methods: Schema.Array(RpcMethod),
  limitations: Schema.Array(Schema.String),
}) {}
