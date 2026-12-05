import { createServer } from "node:http"
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node"
import { Array, Effect, Layer } from "effect"
import { HttpRouter } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { UserNotFound, UsersApi } from "./user-api.js"

/** An explicit, local deterministic target. No storage, credentials or application services. */
const handlers = HttpApiBuilder.group(UsersApi, "users", (handlers) => {
  return Effect.succeed(
    handlers.handleAll({
      list: () => {
        return Effect.succeed([{ id: "demo-user", name: "Ada" }])
      },
      get: ({ params }) => {
        return params.id === "demo-user"
          ? Effect.succeed({ id: "demo-user", name: "Ada" })
          : Effect.fail(new UserNotFound({ message: "No user in this deterministic fixture." }))
      },
      create: ({ payload }) => {
        return Effect.logInfo("Explorer fixture: POST /users").pipe(
          Effect.as({ id: "demo-user", name: payload.name }),
        )
      },
    }),
  )
})

const routes = Layer.mergeAll(
  HttpApiBuilder.layer(UsersApi).pipe(Layer.provide(handlers)),
  HttpRouter.cors({
    allowedOrigins: Array.map([5173, 4173], (port) => {
      return `http://localhost:${port}`
    }),
    allowedMethods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["content-type"],
    credentials: false,
  }),
)

const server = HttpRouter.serve(routes).pipe(
  Layer.provide(NodeHttpServer.layer(createServer, { host: "127.0.0.1", port: 4174 })),
)

Effect.logInfo("Starting Explorer fixture at http://localhost:4174").pipe(
  Effect.andThen(Layer.launch(server)),
  NodeRuntime.runMain,
)
