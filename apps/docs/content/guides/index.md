---
title: Guides
description: Create your docs, connect your Effect definitions and publish the site as static files.
order: 1
---

## Choose a starting point {#build-your-first-site}

- [Start a Markdown site](./getting-started.md). Add a page and open the built site locally.
- [See how Effect references work](./effect-references.md). Follow one Schema from its source file to the generated page.
- [Document a TypeScript library](./typescript-references.md). Publish an exported function’s signature and JSDoc.
- [Migrate an existing site](./migrate.md). Compare old bookmarks with the new routes and heading IDs.
- [Use the docs from an editor or agent](./reading.md#read-a-page-as-markdown). Find the release label and retrieve a guide or generated contract as Markdown.

## Make the site your own

- [Write a page](./writing.md) and [organize navigation and search](./reading.md).
- [Add a code sample, callout or tab group](./components.md).
- [Choose site options](./configuration.md) and [customize the theme](./customization.md).
- [Build and publish](./publishing.md), [look up a CLI command](./cli.md) or [troubleshoot a failed build](./troubleshooting.md).

## Maintain a manual across releases

- [Mount guides from local packages](./configuration.md#mount-guides-from-local-packages) so teams can edit documentation beside their code.
- [Review a contract change](./change-an-api-contract.md) and see which published examples need attention.
- [Keep older releases available](./publishing.md#compose-independently-built-editions) and [connect translated guides](./reading.md#switch-languages-within-a-release).

## Document your Effect app

Follow [Document an Effect API](./document-an-effect-api.md) to connect your own contracts. To look up the definitions this site uses, see [where the examples come from](./effect-references.md#where-the-examples-on-this-site-come-from).

- [Schema references](./schema-references.md), static embeds and optional reader validation.
- [HttpApi references](./http-api.md), OpenAPI downloads and optional requests.
- [RPC references](./rpc.md), OpenRPC downloads and stable links between definitions.
- [Verified examples](./verified-examples.md) for checked JSON requests and marked TypeScript snippets.

You choose which definitions to publish. A site with only Markdown uses the same writing and build workflow.

Browse the [example projects](https://github.com/Mumma6/stato/tree/main/examples) for complete Markdown, Effect Schema and HttpApi sites.

To work on Stato itself, see [Develop from source](./try-locally.md).
