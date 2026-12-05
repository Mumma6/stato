---
title: RPC and stable references
description: Read Effect RPC contracts and link definitions independently of their page URLs.
order: 10
---

## Select existing contracts

Follow [Install reference support](./effect-references.md#install-reference-support), then add the RPC group to your site. If you already documented an HttpApi, use the same selection file.

Keep RPC definitions in a module that does not start handlers, transports or application services. Select a group in the same `references.ts` module as schemas and HttpApi definitions:

```ts
import type { References } from "@stato/docgen/references"
import { UsersRpc } from "./contracts.js"

export default {
  rpcs: [{
    name: "UsersRpc",
    title: "Users RPC",
    route: "/reference/users-rpc/",
    group: UsersRpc,
    version: "1.0.0",
  }],
} satisfies References
```

Stato uses Effect's official `OpenRpc.fromRpcGroup`. The generated [Users RPC](@ref/rpc:UsersRpc) page includes payload, success and error reading, method annotations, streaming item schemas, middleware errors and a downloadable OpenRPC 1.3.2 document. It shares navigation, TOCs, drafts, route validation and search with ordinary Markdown and other references.

Use the RPC page to read and share the contract. Interactive requests on documentation pages are available for [HttpApi](./http-api.md#try-an-endpoint).

## A real group definition

This is the actual small RPC group used by the generated reference above. It declares contracts without starting handlers or a transport:

```ts source="fixtures/user-rpc.ts"
```

## Stable reference links

Use the selection's explicit name, rather than its display title or source filename:

```md
[Users RPC](@ref/rpc:UsersRpc)
[User schema](@ref/schema:User#overview)
[Users API](@ref/http-api:UsersApi)
```

The identity is `kind:name`, where kind is `schema`, `http-api` or `rpc`. Names containing URI-special characters use percent encoding; prefer simple, unique names. Moving a definition module or changing its route leaves this identity intact. Renaming the selection is an identity change. Anchors still refer to the current generated headings and are validated. Reference names must be unique within their kind, including draft selections. Unknown references, unpublished draft targets and missing anchors fail with the originating file and target. Images cannot use reference links.

RPC methods link automatically to selected schemas and errors using declared Schema identifiers from official conversion. The [User](@ref/schema:User) and [UserNotFound](@ref/schema:UserNotFound) definitions are shared with the [HttpApi reference](@ref/http-api:UsersApi). Duplicate Schema identifiers are rejected; display names are never used to guess semantic relationships.

## Schema-backed configuration

Retain the Schema used by `Config.schema` and select that same definition as an ordinary Schema reference:

```ts
import { Config, Schema } from "effect"

export const ReaderSettings = Schema.Struct({
  pageSize: Schema.Int,
  enableSearch: Schema.Boolean,
})

export const readerConfiguration = Config.schema(ReaderSettings, "reader")
```

The [reader settings reference](@ref/schema:ReaderSettings) demonstrates this path. Stato documents declared fields and constraints; it does not parse Config, read secrets, infer environment-variable names, recover defaults from arbitrary Config combinators or execute the configuration. Authors still explain deployment-specific configuration policies.

## Contract limits

The canonical JSON contract and the structural Schema view describe different aspects of the same definitions. JSON Schema approximates validation and transformations; Effect's decoder remains authoritative. Opaque schema features retain their documented structural limits.

OpenRPC may omit error codes and messages that are not declared as literals. The structural error section retains declared and middleware error schemas. Streams use Effect-specific protocol extensions; a generic JSON-RPC client does not automatically implement them. Defects and interruption are protocol concerns and are not an exhaustive catalog of application failures.

Importing trusted modules and evaluating lazy schema constructors still executes definition code. Keep application startup elsewhere. Stato does not acquire Layers, run middleware, call handlers or invoke decoders to generate these pages.
