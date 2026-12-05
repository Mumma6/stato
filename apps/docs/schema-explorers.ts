import { schemaExplorer } from "@stato/ui/explorer"
import { CreateUser } from "./fixtures/user-schema.js"

/** This explicit client entry imports no server, handler or production Layer. */
export default {
  "schema:CreateUser": schemaExplorer(CreateUser),
}
