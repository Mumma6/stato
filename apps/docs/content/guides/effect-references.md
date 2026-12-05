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

| You have                                         | Start here                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| A Schema for a payload, a model or a typed error | [Generate a Schema reference and embed it in a guide](./schema-references.md).        |
| An HttpApi contract                              | [Generate operation pages and OpenAPI JSON](./http-api.md).                           |
| An RPC group                                     | [Document procedures and export OpenRPC](./rpc.md).                                   |
| A retained Schema passed to `Config.schema`      | [Document the configuration's declared fields](./rpc.md#schema-backed-configuration). |
| Examples readers should be able to copy          | [Check selected examples against your code](./verified-examples.md).                  |

## How the references are generated

Effect owns the Schema representations and OpenAPI/OpenRPC conversion. Stato turns the selected definitions into readable pages, connects them to authored explanations and selected schemas/errors, validates publication and links, and delivers one navigable, searchable static site. The original JSON exports remain available for other tooling.

## Install reference support

For the unpublished preview, see [local package setup](./try-locally.md#add-effect-references).

In your existing Stato project, install the reference adapter and the matching Effect version. If your project already declares that Effect version, keep the existing dependency.

```sh
npm install -D @stato/docgen effect@4.2.0
```

Follow the [Schema guide](./schema-references.md) for a complete first reference. It shows the definition, the selection in `references.ts`, the entry in `stato.config.ts` and the link from Markdown. The [HttpApi](./http-api.md) and [RPC](./rpc.md) guides add contracts to the same selection file.

For optional Schema validation or HttpApi requests in the browser, install the UI helpers as well:

```sh
npm install -D @stato/ui
```

Static references only need the selected definitions. Set up an API target or a browser registration when you want interaction. The optional official TypeScript and example-verification tools have their own [installation steps](./verified-examples.md).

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
