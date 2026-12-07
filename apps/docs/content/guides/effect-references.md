---
title: How Effect references work
description: Follow an Effect Schema from its source file through Stato's reference selection to the published page, and find the source of each example on this site.
order: 4
---

## Start with a definition you already have

A Schema is a TypeScript value you define with Effect. It describes the data your application accepts or produces, including fields, types and validation rules. In Stato, you select the definitions you want to publish. The build reads those definitions and generates reference pages alongside the guides you write in Markdown.

### 1. Find the definition in your code

The homepage uses `Invite`, a small example declared in this site's `fixtures/invite.ts`. In your project, start with a Schema your app already exports.

```ts source="fixtures/invite.ts"
```

### 2. Select it for publication

In a [Stato project with reference support](#install-reference-support), create `references.ts` next to `stato.config.ts`. If you are following along, save the file above as `fixtures/invite.ts`.

```ts
import type { References } from "stato-docs/references"
import { Invite } from "./fixtures/invite.js"

export default {
  schemas: [
    { name: "Invite", title: "Invite", route: "/reference/invite/", schema: Invite },
  ],
} satisfies References
```

In `stato.config.ts`, add `references: "references.ts"` to your existing config object. Stato loads that module and follows its imports. Here, `schema: Invite` tells Stato which value to read, `name` gives the selection a stable identity and `route` sets the page URL.

## How the references are generated

Run `npm run build` and `npm run preview` to see the result at `/reference/invite/`. Stato reads the Schema through Effect's representation API. In the [generated Invite reference](@ref/schema:Invite), `name` is a required string with minimum length 2, and `role` accepts `"reader"` or `"editor"`. Change the length in the Schema and rebuild. The page and any guide that embeds it pick up the new rule from the same definition.

The same selection file can contain `apis` for HttpApi contracts and `rpcs` for RPC groups. Stato uses Effect's OpenAPI and OpenRPC converters to generate their references and downloads. An operation shows the schemas declared in its contract. To give a named Schema its own page, also select it in `schemas`. For example, [Create a user](@ref/http-api:UsersApi#post-users) links to the separately selected [CreateUser Schema](@ref/schema:CreateUser).

## Where the examples on this site come from

Most of the Effect contracts on this site are examples kept in the docs workspace. The Stato configuration references come from the framework's own definitions. The site's [reference selection](https://github.com/Mumma6/stato/blob/main/apps/docs/references.ts) imports both.

| What you see                                                                                                                                     | Where it comes from                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Invite](@ref/schema:Invite), also embedded on the homepage                                                                                      | [`fixtures/invite.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/fixtures/invite.ts) declares the fields and their checks.                                                                                                                                                                                           |
| [Users API](@ref/http-api:UsersApi), [CreateUser](@ref/schema:CreateUser), [User](@ref/schema:User) and [UserNotFound](@ref/schema:UserNotFound) | [`fixtures/user-schema.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/fixtures/user-schema.ts) declares the data. [`fixtures/user-api.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/fixtures/user-api.ts) assigns it to HTTP requests, responses and errors, including the 404 status for `UserNotFound`. |
| [Users RPC](@ref/rpc:UsersRpc) and [Reader settings](@ref/schema:ReaderSettings)                                                                 | [`fixtures/user-rpc.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/fixtures/user-rpc.ts) reuses the `User` and `UserNotFound` schemas in RPC procedures. It also declares the example `ReaderSettings` Schema passed to `Config.schema`.                                                                             |
| [StatoConfig](@ref/schema:StatoConfig) and [PageMetadata](@ref/schema:PageMetadata)                                                              | [`packages/core/src/Config.ts`](https://github.com/Mumma6/stato/blob/main/packages/core/src/Config.ts) and [`PageMetadata.ts`](https://github.com/Mumma6/stato/blob/main/packages/core/src/PageMetadata.ts) define what Stato accepts in the site config and page frontmatter.                                                 |
| [Greeting API](/reference/greeting/)                                                                                                             | The site selects [`fixtures/greeting.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/fixtures/greeting.ts) through `typescriptReferences` in [`stato.config.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/stato.config.ts). This uses TypeScript signature and JSDoc extraction.                           |

## Install reference support

A Markdown site needs no Effect imports. Stato includes Schema, HttpApi and RPC reference generation. If you want to publish Effect definitions and your project does not already declare the [compatible Effect version](./compatibility.md), add it:

```sh
npm install -D --save-exact effect@4.2.0
```

If you type-check your docs project, add `references.ts`, your definition files and any browser registration modules to your [tsconfig include list](./configuration.md#check-configuration-with-typescript). Install the optional tools only if you [publish TypeScript references](./typescript-references.md) or [verify marked TypeScript examples](./verified-examples.md).

## Connect explanations to definitions

In Markdown, use `[Invite](@ref/schema:Invite)` to link to the page or `::Schema{ref="schema:Invite"}` to embed the generated reference. The name comes from the selection in `references.ts`. You can move the page by changing its route and keep these links intact. See [stable references](./rpc.md#stable-reference-links) for more kinds and links to individual fields or operations.

## Keep inspection and execution separate

- **Reference generation** runs during dev or build. Loading the selected modules executes their top-level code. Keep server startup in a separate module. Static references can be built with the API offline and without running a Schema decoder on sample data.
- **Reader interactions** are opt-in. The **Try this schema** form on the [Schema guide](./schema-references.md#live-example-from-stato-docs) runs the `CreateUser` decoder in the browser because the site explicitly registers it in [`schema-explorers.ts`](https://github.com/Mumma6/stato/blob/main/apps/docs/schema-explorers.ts). [Sending an HTTP request](./http-api.md) also requires separate setup and a reachable API.
- **Example checks** are another opt-in. A [checked JSON request](./verified-examples.md#check-a-json-example-against-a-schema) runs against the selected Schema during verification. A plain code fence is rendered as code.

## Put it to work

- [Publish a Schema reference and embed it in a guide](./schema-references.md).
- [Connect an existing HttpApi and its Schemas](./document-an-effect-api.md).
- [Document an RPC group and download OpenRPC](./rpc.md).
- [Publish the Schema behind your Effect configuration](./configuration-references.md).

## Publish a Schema declaration catalog

Open the [UserNotFound reference](@ref/schema:UserNotFound) on this site. Under **Used by**, follow the operation or RPC method that declares the error. To publish the same links in your own manual, add `declarationCatalog` to an existing configuration
that selects Schema references:

```ts
import { defineConfig } from "stato-docs"

export default defineConfig({
  site: { title: "Catalog SDK" },
  references: "references.ts",
  declarationCatalog: { package: "@example/catalog-sdk", release: "1.2.0" },
})
```

Build from the directory containing the configuration. Open
`dist/stato-site.json` and follow its `declarationCatalog` path on the
preview. Look for your selected Schema and a field. Each field lists its
representation, its requiredness within the containing object, its constraints
and the exact HTML fragment to open. An opaque check represents a runtime rule
whose implementation Stato cannot inspect. For a reproducible build, pin the
version of the package being documented. If you omit `release`, the catalog
reports the package release as unknown.

The catalog includes selected published Schemas and stable fields. It omits
drafts and fields that have no unambiguous property path. Remove the
`declarationCatalog` setting to omit the file and manifest link.

### Read HttpApi request and response relationships

With the catalog enabled, select an HttpApi alongside your Schemas. Find its
operation record by OpenAPI operation ID. The record lists the HTTP method,
path and effective parameters. Its edges describe parameters and request
bodies as input, and responses as output. Error status codes have a distinct
role. Follow the edge's artifact path and JSON pointer to inspect the exact
wire entry.

A direct wire reference to a uniquely selected encoded Schema links to that
Schema. Anonymous and composite wire shapes stay inline. A component with no
verified selected Schema has an unknown catalog target. An OpenAPI override
or transform is identified in the evidence for the generated artifact. These
records describe the wire contract and its provenance. Runtime validation
still follows your application's Effect definitions.

### Read RPC application errors and stream items

Select an RpcGroup alongside your Schemas to add RPC method records. The
catalog distinguishes request payloads, unary results, stream items and
application errors. When middleware contributes to the declared failure
schema, the error edges are labeled as a combined reading. Follow the
fragment to the structural Schema reading for that part of the method.

The method record preserves the emitted OpenRPC stream extension, including
the wire encoding and control methods. A method can declare an application
error that has no literal code or message in OpenRPC. The catalog retains its
declared Schema relationship and reports the missing wire error details as
unknown. Transport failures, defects and interruption stay in the protocol
description when present.

### Trace a selected Schema back to its guide

Set `guideKey: register` in the guide frontmatter when publishing a declaration catalog. Keep the key stable as the guide moves. The catalog pairs it with the package that owns the guide.

A link such as `[Reader input](@ref/schema:RegisterReader)` records an authored reference. A `Schema` embed records a separate use of the same declaration. Fences are listed in guide order, and included code regions carry their source file and line range.

A file-backed JSON fence with `verify="@ref/schema:RegisterReader"` records successful validation when the production build checks its input. Development builds record the authored input. Ordinary fences carry no validation claim. When a check fails, the build reports the input file and any failing field paths.

### Follow the uses of a declaration

With `declarationCatalog` enabled, open a selected Schema reference and look for **Used by**. An error shared by an HttpApi endpoint and RPC procedures links directly to the operation and the RPC error sections. Guide links, Schema embeds and verified JSON examples appear under their own labels when keyed guides supply those relationships.

The published Markdown includes the same links to the reference sections. Drafts are excluded, and a declaration with no recorded uses has no panel. The catalog reports unresolved targets separately because it can only connect relationships it can establish from the selected definitions.
