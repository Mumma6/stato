import { Config, Schema } from "effect"
import { OpenRpc, Rpc, RpcGroup } from "effect/rpc"
import { NotFound, User } from "./user-api.js"

/** Definition-only RPC contracts. No handlers, transport or server is configured. */
export const UsersRpc = RpcGroup.make(
  Rpc.make("FindUser", {
    payload: { id: Schema.String },
    success: User,
    error: NotFound,
  }).annotateMerge(
    OpenRpc.annotations({
      summary: "Find a user",
      description: "Read one user using its identifier.",
    }),
  ),
  Rpc.make("UserEvents", { success: User, error: NotFound, stream: true }).annotate(
    OpenRpc.Summary,
    "Stream user updates",
  ),
)

/** Retain the actual schema passed to Config.schema; documentation never parses Config. */
export const ReaderSettings = Schema.Struct({
  pageSize: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })).annotate({
    description: "Maximum entries per page.",
  }),
  enableSearch: Schema.Boolean.annotate({ description: "Enable the local search experience." }),
}).annotate({
  identifier: "ReaderSettings",
  description: "Illustrative schema-backed reader configuration.",
})

export const readerConfiguration = Config.schema(ReaderSettings, "reader")
