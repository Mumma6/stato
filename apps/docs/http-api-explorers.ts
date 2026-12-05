import { httpApiExplorer } from "@stato/ui/http-api-explorer"
import { Effect } from "effect"
import { HttpApiClient } from "effect/http-api"
import { UsersApi } from "./fixtures/user-api.js"
import { CreateUser } from "./fixtures/user-schema.js"

export default {
  "http-api:UsersApi": {
    "users.create": httpApiExplorer({
      target: "http://localhost:4174",
      input: CreateUser,
      execute: (payload) => {
        return Effect.gen(function* () {
          const client = yield* HttpApiClient.make(UsersApi)

          return yield* client.users.create({ payload })
        })
      },
    }),
  },
}
