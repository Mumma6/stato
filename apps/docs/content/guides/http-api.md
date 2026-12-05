---
title: HttpApi references
description: Generate connected API documentation from existing Effect contracts.
order: 7
---

## Document the contract

For a first reference, follow [Document an Effect API](./document-an-effect-api.md) from source to build. This page covers HttpApi selection, OpenAPI exports and optional browser requests in more detail.

Stato Reference reads an existing Effect HttpApi and uses the official OpenAPI converter. It documents methods, paths, parameters, request bodies, response statuses, declared errors and authentication requirements without running handlers or starting a server.

Read the generated [Users API](/reference/users-api/) and its linked [CreateUser](/reference/create-user/), [User](/reference/user/) and [UserNotFound](/reference/user-not-found/) schemas. These are illustrative definitions; Stato does not provide a live users API.

## A real contract example

This website uses the following HttpApi contract. The [walkthrough includes the companion Schema file](./document-an-effect-api.md#request-response-and-error-schemas).

```ts source="fixtures/user-api.ts"
```

## Select an API

Use one definition-only reference module for Schema and HttpApi selections:

```ts
import type { References } from "@stato/docgen/references"
import { UsersApi } from "./definitions/user-api.js"
import { CreateUser } from "./definitions/user-schema.js"

export default {
  schemas: [
    {
      name: "CreateUser",
      title: "Create user",
      route: "/reference/create-user/",
      schema: CreateUser,
    },
  ],
  apis: [
    {
      name: "UsersApi",
      title: "Users API",
      route: "/reference/api/",
      api: UsersApi,
    },
  ],
} satisfies References
```

Set `references` to that module path in `stato.config.ts`. The earlier schemaReferences option remains supported for existing sites; if both options are present they must select the same file. Each selection supports description, draft, order and an optional guide link to a real documentation page.

## Connect schemas and errors

Give shared schemas unique identifier annotations and select them in the same reference module. OpenAPI component references link to the corresponding JSON Schema section and, when selected, the Effect Schema page. Use the same identifier for the same logical schema. Ambiguous selected identifiers fail with a diagnostic. Anonymous schemas remain visible inline but do not get an inferred cross-page identity.

These links use the same document index, deployment base, draft policy and broken-link checks as Markdown. They currently connect schemas and API contracts. The same selected schemas can also be reused by [RPC references](./rpc.md). Service relationships and undeclared error relationships remain future work.

## Read and export

The generated page contains static HTML, including its endpoint navigation and schema details. Download OpenAPI JSON for use with other tooling. The JSON file is emitted beside its documentation page, receives the deployment base and is omitted when the API is a production draft. A public file cannot replace it.

JSON Schema shows the wire representation chosen by Effect's converter. It does not reproduce every Effect validation rule or transformation. Named schemas retain their separate Effect reference pages. Conversion errors identify the selected definition module and API name. Path-item references introduced by custom OpenAPI overrides are not yet supported by the reading projection.

## Keep execution separate

Reference entry modules and their imports execute trusted top-level TypeScript. Keep contracts separate from server bootstrap code. Stato does not invoke handlers, decoders, middleware implementations, default Effects or production Layers. Official conversion may evaluate lazy schema construction and custom conversion annotations.

Optional HttpApi Explorer requests are available through the explicit browser configuration below. Static documentation and ordinary Markdown remain usable without them.

## Try an endpoint

Install the optional UI helpers from [reference setup](./effect-references.md#install-reference-support). Set httpApiExplorer: "http-api-explorers.ts" in stato.config.ts. Its browser-safe module maps a selected API's stable identity to existing OpenAPI operation IDs:

```ts
import { httpApiExplorer } from "@stato/ui/http-api-explorer"
import { Effect } from "effect"
import { HttpApiClient } from "effect/http-api"
import { UsersApi } from "./definitions/user-api.js"
import { CreateUser } from "./definitions/user-schema.js"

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
```

The input is the original Schema, not duplicated field declarations. Its decoded value is passed to the typed client callback; HttpApiClient owns wire encoding and success/error decoding. For a method with parameters or query data, select a Schema describing that input and pass its decoded parts to the corresponding typed method. This first API deliberately uses an explicit client callback; it does not dynamically reconstruct arbitrary methods from OpenAPI JSON. The operation ID must match the selected reference, and the callback must call that operation. Stato validates identity/operation presence, not equivalence between independently supplied definitions.

Only this explicit module and its imports are bundled. Keep it separate from server bootstrap, credentials and production Services. Input decoders require no services; callbacks may require HttpClient only. Use its supplied transport with API-relative paths and no baseUrl override. Targets must be absolute HTTP(S) URLs without embedded credentials, query or fragment. A target path prefix is allowed and is independent of the documentation base.

Choose Try this endpoint, edit test values, then choose Send request. Opening the panel or editing a field does not send anything. Cancel request interrupts the native UI Command and aborts its scoped fetch; Reset clears the form and previous response. The page displays the configured target, HTTP status, response body as text and contract/network failures. Responses are bounded to 64 KiB before official client decoding; the complete submission has a ten-second cooperative timeout. Redirects are refused, browser credentials are omitted, Cookie/Authorization headers are removed and tracing propagation is disabled. Other explicitly supplied headers remain subject to browser CORS. This slice has no credential editor, streaming/upload UI, automatic retries or RPC execution.

Browser modules and callbacks are trusted code. They can perform their own effects or bypass the supplied transport; these policies govern the supplied HttpClient rather than sandboxing arbitrary TypeScript. Never embed production secrets. A cross-origin target must allow the documentation site's origin and selected methods/headers through CORS. HTTPS documentation also requires a target allowed by the browser's mixed-content policy. Cancellation stops waiting and reading; it cannot undo server-side changes already made.

## Run Stato's local test target

The generated [Users API](/reference/users-api/#post-users) demonstrates the original CreateUser contract. From the repository root, run:

```sh
pnpm dev
# In a separate terminal:
pnpm --filter @stato/docs dev:api
```

The optional fixture listens on 127.0.0.1:4174 and accepts browser origins on localhost:5173 (dev) and localhost:4173 (built preview). It returns the deterministic user ID demo-user, logs submitted requests and stores nothing. It starts only through the explicit command and releases its server on shutdown. Root pnpm dev still starts only docs. The fixture is never imported into the browser or started during a build.

Static operation reading, links and OpenAPI downloads remain complete without JavaScript or with enhanceContent: false. Ordinary Markdown and reference-only projects require no target or explorer configuration. RPC requests and automatically derived multi-part operation editors are later work.
