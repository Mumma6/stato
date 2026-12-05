import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api"

import { CreateUser, User, UserNotFound } from "./user-schema.js"

export { CreateUser, User, UserNotFound } from "./user-schema.js"

const NotFound = UserNotFound.annotate({
  identifier: "UserNotFound",
  description: "The requested user does not exist.",
}).pipe(HttpApiSchema.status(404))

export { NotFound }

export const UsersApi = HttpApi.make("example-users")
  .add(
    HttpApiGroup.make("users").add(
      HttpApiEndpoint.get("list", "/users", {
        query: { search: Schema.optionalKey(Schema.String) },
        success: Schema.Array(User),
      }).annotateMerge(
        OpenApi.annotations({
          summary: "List users",
          description: "Filter users by an optional search term.",
        }),
      ),
      HttpApiEndpoint.get("get", "/users/:id", {
        params: { id: Schema.String },
        headers: { "x-request-id": Schema.optionalKey(Schema.String) },
        success: User,
        error: NotFound,
      }).annotateMerge(OpenApi.annotations({ summary: "Find a user" })),
      HttpApiEndpoint.post("create", "/users", {
        payload: CreateUser,
        success: User.pipe(HttpApiSchema.status(201)),
      }).annotateMerge(OpenApi.annotations({ summary: "Create a user" })),
    ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "Example Users API",
      version: "1.0.0",
      description:
        "Definition-only contracts used to demonstrate Stato Reference. An optional local test target implements these contracts.",
    }),
  )
