---
title: RPC and stable references
description: Read Effect RPC contracts and link definitions independently of their page URLs.
order: 10
---

## Use an existing RPC group {#a-real-group-definition}

In a [Stato project with reference support](./effect-references.md#install-reference-support), import the same RPC group your client and server use. Keep the module that starts the transport separate.

To reproduce the Users example, create a `definitions/` folder beside your site configuration. Save the [user Schema and HttpApi modules](./document-an-effect-api.md#import-the-contracts-your-app-uses) there as `user-schema.ts` and `user-api.ts`. Save this third module as `definitions/user-rpc.ts`. It reuses the user and error Schemas and defines a lookup and an event stream.

```ts source="fixtures/user-rpc.ts"
```

## Select existing contracts

Create `references.ts` beside `stato.config.ts`, or add the `rpcs` selection to your existing file.

```ts
import type { References } from "stato-docs/references"
import { UsersRpc } from "./definitions/user-rpc.js"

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

Set `references: "references.ts"` in the site configuration. Run `npm run build` and `npm run preview`, then open `/reference/users-rpc/`. Compare it with the generated [Users RPC reference](@ref/rpc:UsersRpc). A caller can look up the ID to send to `FindUser`, the user it returns and the error to handle. For `UserEvents`, the reference describes each item in the stream. The OpenRPC 1.3.2 download comes from Effect’s `OpenRpc.fromRpcGroup`.

Use the RPC page to read and share the contract. Interactive requests on documentation pages are available for [HttpApi](./http-api.md#try-an-endpoint).

## Stable reference links

Use the selection's explicit name, rather than its display title or source filename:

```md
[Users RPC](@ref/rpc:UsersRpc)
[User schema](@ref/schema:User#overview)
[Users API](@ref/http-api:UsersApi)
```

The identity is `kind:name`, where the kind is `schema`, `http-api`, `rpc`, [`cli`](./cli.md#generate-a-reference-for-your-own-effect-cli) or [`openapi`](./http-api.md#publish-a-local-openapi-contract). Names containing URI-special characters use percent encoding; prefer simple, unique names. Moving a definition module or changing its route leaves this identity intact. Renaming the selection is an identity change. Anchors still refer to the current generated headings and are validated. Reference names must be unique within their kind, including draft selections. Unknown references, unpublished draft targets and missing anchors fail with the originating file and target. Images cannot use reference links.

RPC methods link automatically to selected schemas and errors using declared Schema identifiers from official conversion. The [User](@ref/schema:User) and [UserNotFound](@ref/schema:UserNotFound) definitions are shared with the [HttpApi reference](@ref/http-api:UsersApi). Duplicate Schema identifiers are rejected; display names are never used to guess semantic relationships.

## Schema-backed configuration

If you use `Config.schema`, [publish the Schema behind your settings](./configuration-references.md). It can share the same selection file as an RPC group.

## Contract limits

The canonical JSON contract and the structural Schema view describe different aspects of the same definitions. JSON Schema approximates validation and transformations; Effect's decoder remains authoritative. Opaque schema features retain their documented structural limits.

OpenRPC may omit error codes and messages that are not declared as literals. The structural error section retains declared and middleware error schemas. Streams use Effect-specific protocol extensions; a generic JSON-RPC client does not automatically implement them. Defects and interruption are protocol concerns and are not an exhaustive catalog of application failures.

Importing trusted modules and evaluating lazy schema constructors still executes definition code. Keep application startup elsewhere. Stato does not acquire Layers, run middleware, call handlers or invoke decoders to generate these pages.
