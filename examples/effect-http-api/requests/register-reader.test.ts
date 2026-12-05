import { test } from "node:test"
import { Schema } from "effect"
import { RegisterReader } from "../definitions/catalog-api.ts"
import request from "./register-reader.json" with { type: "json" }

test("POST /readers accepts requests/register-reader.json shown in content/register.md", () => {
  Schema.decodeUnknownSync(RegisterReader)(request)
})
