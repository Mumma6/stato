---
title: Use an existing workspace Schema
description: Publish a reference directly from an Effect package in your workspace.
---

Start with a [Stato project](./getting-started.md) in your workspace. This example assumes a package named `@example/contracts` exports `WorkflowFailureSchema` with a `retryable` field. Substitute your package name, exported Schema and field link throughout.

Build your application package first. Its package exports must point to existing JavaScript and declaration files. For example, run `npm run build --workspace @example/contracts` or `pnpm --filter @example/contracts build` from your own workspace root.

Declare that contracts package in the docs package’s dependencies (for a pnpm workspace, use `"@example/contracts": "workspace:*"` and run `pnpm install` at the workspace root). In the docs package, create `references.ts`:

```ts
import { WorkflowFailureSchema } from "@example/contracts"
import type { References } from "stato-docs/references"

export default {
  schemas: [{ name: "WorkflowFailure", schema: WorkflowFailureSchema }],
} satisfies References
```

Set `references: "./references.ts"` in `stato.config.ts`. Add this to an ordinary Markdown page:

```md
[When a failure can be retried](@ref/schema:WorkflowFailure#field-retryable)
```

From your docs package, run your TypeScript check, then build and preview:

```sh
npm run typecheck
npx stato build
npx stato preview
```

Open the guide and follow the link to the generated declaration. The default route is `/reference/workflow-failure/`. You can override the title and route while keeping the selection identity, and retain an old URL with `aliases`. Import directly from a definition-only package entry. Static reference generation inspects the Schema without running decoders, application services or example tests.

If Vite cannot resolve the package, check that its built export exists and run the dependency build again. For mixed versions, check the [compatibility matrix](./compatibility.md). Read more about [Schema references and explorers](./schema-references.md), [HttpApi](./http-api.md), [RPC](./rpc.md) and [example verification](./verified-examples.md).

## Give product manuals separate navigation

After you have mounted packages or grouped guides, set `navigationSections` in the site configuration to choose which existing top-level navigation trees get their own sidebars. Each section has an `id`, a reader-facing `title` and a canonical `root` such as `/sdk/`. Choose a published top-level page or a directory with a published landing page. Use directory navigation metadata to order and title the pages it contains. The deployment base is separate from the root selector.

```ts
navigationSections: [
  { id: "sdk", title: "SDK", root: "/sdk/" },
  { id: "operations", title: "Operations", root: "/operations/" },
],
```

Open a guide directly under one of the selected trees and check the highlighted section link, sidebar, breadcrumbs and Previous and Next links. The last guide in a section has no Next link into another product. Link across sections explicitly in Markdown or use the header's section links. Unassigned pages keep the shared navigation and header shortcuts. Adding a section does not change guide URLs or create an edition. A page keeps one placement in the navigation tree.
