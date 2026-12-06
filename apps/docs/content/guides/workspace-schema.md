---
title: Use an existing workspace Schema
description: Publish a reference directly from an Effect package in your workspace.
---

Build your application package first. Its package exports must point to existing JavaScript and declaration files. For example, run `npm run build --workspace @example/contracts` or `pnpm --filter @example/contracts build` from your own workspace root.

In the docs package, add the application package as a dependency and create `references.ts`:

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
