---
title: HttpApi references
description: Generate connected API documentation from existing Effect contracts.
order: 7
---

## Document the contract

For a first reference, follow [Document an Effect API](./document-an-effect-api.md) from source to build. This page covers HttpApi selection, OpenAPI exports and optional browser requests in more detail.

When a client needs the request body or a response status, link to the operation in the generated reference. Stato reads the methods, paths, parameters, responses and security declarations from Effect’s OpenAPI conversion. The service can stay offline.

Read the generated [Users API](/reference/users-api/) and its linked [CreateUser](/reference/create-user/), [User](/reference/user/) and [UserNotFound](/reference/user-not-found/) schemas. These are illustrative definitions; Stato does not provide a live users API.

## A real contract example

This website uses the following HttpApi contract. The [walkthrough includes the companion Schema file](./document-an-effect-api.md#request-response-and-error-schemas).

```ts source="fixtures/user-api.ts"
```

## Select an API

Use one definition-only reference module for Schema and HttpApi selections:

```ts
import type { References } from "stato-docs/references"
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

These links connect selected schemas and API contracts using the same deployment base, draft policy and broken-link checks as Markdown. Reuse the same selected schemas in [RPC references](./rpc.md).

## Read and export

The generated page contains static HTML, including its endpoint navigation and schema details. Download OpenAPI JSON for use with other tooling. The JSON file is emitted beside its documentation page, receives the deployment base and is omitted when the API is a production draft. A public file cannot replace it.

Read a parameter's allowed string values beside its name. For a request or response with a named model, follow its type link to the fields in the same API reference. An array links to its item model. Fields show their required status, supported string-length limits and descriptions. **View JSON** opens the exact definition with the keyboard or pointer, including with JavaScript disabled. For compound schemas, streaming media and other shapes without a complete compact reading, the page displays the original JSON directly.

JSON Schema shows the wire representation chosen by Effect's converter. Named schemas have separate Effect reference pages for their structural details. Conversion errors identify the selected definition module and API name. Each operation includes parameters declared on its Path Item. An operation can override a parameter with the same name and location. The reader sees whether the effective header, query or path parameter is required. Use inline path items and parameter objects in custom OpenAPI overrides. A reference in either position produces a build diagnostic. Version 0.1.0 only displays operation-level parameters.

## Keep execution separate

Reference entry modules and their imports execute trusted top-level TypeScript. Keep contracts separate from server bootstrap code. Stato does not invoke handlers, decoders, middleware implementations, default Effects or production Layers. Official conversion may evaluate lazy schema construction and custom conversion annotations.

Optional HttpApi Explorer requests are available through the explicit browser configuration below. Static documentation and ordinary Markdown remain usable without them.

## Try an endpoint

The installed `stato-docs` package includes the explorer helper. Set `httpApiExplorer: "http-api-explorers.ts"` in `stato.config.ts`. Its browser-safe module maps a selected API's stable identity to existing OpenAPI operation IDs:

```ts
import { httpApiExplorer } from "stato-docs/http-api-explorer"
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

The form uses the original Schema. It passes the decoded value to the typed client callback. HttpApiClient handles wire encoding and success/error decoding. For a method with parameters or query data, describe the input in a Schema and pass its decoded parts to the corresponding typed method. Match the operation ID to the selected reference and call the same operation in the callback. Stato validates the reference identity and operation ID.

Only this explicit module and its imports are bundled. Keep it separate from server bootstrap, credentials and production Services. Input decoders require no services; callbacks may require HttpClient only. Use its supplied transport with API-relative paths and no baseUrl override. Targets must be absolute HTTP(S) URLs without embedded credentials, query or fragment. A target path prefix is allowed and is independent of the documentation base.

Choose Try this endpoint, edit test values, then choose Send request. Opening the panel or editing a field does not send anything. Cancel request interrupts the native UI Command and aborts its scoped fetch; Reset clears the form and previous response. The page displays the configured target, HTTP status, response body as text and contract/network failures. Responses are bounded to 64 KiB before official client decoding; the complete submission has a ten-second cooperative timeout. Redirects are refused, browser credentials are omitted, Cookie/Authorization headers are removed and tracing propagation is disabled. Other explicitly supplied headers remain subject to browser CORS. Use the explorer for bounded HTTP requests to a test service.

Browser modules and callbacks are trusted code. They can perform their own effects or bypass the supplied transport; these policies govern the supplied HttpClient rather than sandboxing arbitrary TypeScript. Never embed production secrets. A cross-origin target must allow the documentation site's origin and selected methods/headers through CORS. HTTPS documentation also requires a target allowed by the browser's mixed-content policy. Cancellation stops waiting and reading; it cannot undo server-side changes already made.

## Read an example contract

Open the generated [Users API](/reference/users-api/#post-users) to see a request body, the response schema and the OpenAPI download. In your own documentation, configure the explorer with a test endpoint reachable from the reader's browser.

Operation details, links and OpenAPI downloads work without JavaScript or with `enhanceContent: false`. Configure a target when you want readers to send requests from the explorer.

## Publish a local OpenAPI contract

If your service already exports OpenAPI, save a self-contained OpenAPI 3.1.0 JSON file in your docs project, for example `contracts/books.json`. Give each operation a unique `operationId`. In the project directory, select the file in `references.ts`.

```ts
import type { References } from "stato-docs/references"

export default {
  openApis: [
    {
      name: "Books",
      title: "Books API",
      route: "/reference/books/",
      source: "contracts/books.json",
    },
  ],
} satisfies References
```

Set `references: "references.ts"` in `stato.config.ts` and run `stato build`. Open `/reference/books/` in preview and follow **Download OpenAPI JSON** to get the original file. Link to the reference from a guide with `@ref/openapi:Books`. Use the link on an operation heading to copy its stable fragment. The declaration catalog records the imported file as the source for the wire contract.

The import accepts direct local component Schema references in a self-contained file. For a split contract, add `files: ["contracts/models/book.json", "contracts/models/common.json"]` alongside `source`. List each additional JSON file relative to the project root. A Schema `$ref` resolves its file path relative to the file containing the reference, so `contracts/books.json` can link to `./models/book.json#/$defs/Book`. Preview updates when a selected file changes.

The download for a split contract bundles the selected Schema references into one JSON file for offline use. Recursive schemas retain their links. Bundled components record their original file and JSON Pointer in `x-stato-bundle-source`. Missing or unselected targets, symbolic links, network URLs, non-Schema references, Schema base changes with `$id` and unsupported OpenAPI dialects produce a build error. The reference works without JavaScript and describes published wire data. Native Effect decoders, application error semantics and typed request controls are unavailable for imported files.
