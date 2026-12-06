---
title: Effect integration overview
description: Turn the Effect definitions you already maintain into reference pages alongside your guides.
order: 4
---

## Start with a definition you already have

Keep explanations and examples in Markdown. Start with one Effect definition that readers need to understand, such as a Schema for a request payload. Stato generates its reference page on each build, so readers see the fields and checks from the same Schema your app uses.

:::Card{title="Document an Effect API from start to finish" href="/guides/document-an-effect-api/"}
Use a real HttpApi contract and its Schemas to build connected references and an authored usage guide.
:::

| You have                                         | Start here                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| A Schema for a payload, a model or a typed error | [Generate a Schema reference and embed it in a guide](./schema-references.md).   |
| An HttpApi contract                              | [Document operations on one API page and download OpenAPI JSON](./http-api.md).  |
| An RPC group                                     | [Document procedures and export OpenRPC](./rpc.md).                              |
| A retained Schema passed to `Config.schema`      | [Document the configuration's declared fields](./configuration-references.md).   |
| Exported TypeScript functions and types          | [Publish signatures and JSDoc for a library module](./typescript-references.md). |
| Examples readers should be able to copy          | [Check selected examples against your code](./verified-examples.md).             |

## How the references are generated

Effect owns the Schema representations and OpenAPI/OpenRPC conversion. For example, the [Create a user operation](@ref/http-api:UsersApi#post-users) links to the [Schema for its request body](@ref/schema:CreateUser). Readers can check which fields to send, then return to the guide. API clients and tools can read the [OpenAPI document](/reference/users-api/openapi.json) from the same build.

## Install reference support

Stato includes Schema, HttpApi and RPC reference generation. If your project imports Effect definitions and does not already declare the compatible Effect version, add it:

```sh
npm install -D effect@4.2.0
```

Follow the [Schema guide](./schema-references.md) for a complete first reference. It shows the definition, the selection in `references.ts`, the entry in `stato.config.ts` and the link from Markdown. The [HttpApi](./http-api.md) and [RPC](./rpc.md) guides add contracts to the same selection file.

Static references only need the selected definitions. For an interactive reference, register your Schema or configure a test API target using the helpers exported by `stato-docs`. Install the optional tools only if you [publish TypeScript references](./typescript-references.md) or [verify marked TypeScript examples](./verified-examples.md).

If you use TypeScript checking, add `references.ts`, your definition files and any browser registration modules to your [tsconfig include list](./configuration.md#check-configuration-with-typescript).

## Connect explanations to definitions

Use stable links in Markdown:

```md
[Person](@ref/schema:Person)
```

A selected name identifies the reference independently of its route. Moving a generated page can keep authored links and navigation selections intact. Renaming a selection changes its identity. See [stable references](./rpc.md#stable-reference-links) for kinds, anchors and validation.

Schema definitions can also be embedded statically. Optional Schema validation and HttpApi requests use separate browser-safe modules; they never start merely because a reference exists.

## Keep inspection and execution separate

Definition modules and imports execute top-level TypeScript, and official converters may construct lazy schemas. Keep application startup elsewhere. Stato does not start handlers/transports, acquire production Layers or run decoders to generate static references.

Marked-example execution is a separate opt-in test/build workflow. Browser explorers run only explicitly registered behavior after reader interaction. Neither is an arbitrary-code sandbox.
