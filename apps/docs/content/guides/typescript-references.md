---
title: Document a TypeScript library
description: Publish the signatures, descriptions and examples from a public TypeScript module alongside your Markdown guides.
---

Use a TypeScript reference when readers need to know what they can import and how to call it. Write the usage guide in Markdown and keep the function signature and JSDoc with the implementation. For a request payload’s fields and validation rules, use a [Schema reference](./schema-references.md).

## Select a public module

Start in a [Stato project](./getting-started.md). Install the parser, its TypeScript loader and the compiler it supports in the docs project:

```sh
npm install -D --save-exact @effect/docgen@4.2.1 tsx@4.23.15 typescript@5.9.3
```

Select an existing public source file, or create `src/loan.ts` with this example:

```ts
/**
 * Lending periods for the library catalog.
 * @since 1.0.0
 */

/**
 * Return the number of days a reader can borrow an item.
 * @since 1.0.0
 */
export const loanDays = (format: "book" | "magazine"): number => {
  return format === "book" ? 21 : 7
}
```

Add the module to `stato.config.ts`. Paths start at the docs project root. Each selection publishes a page at the route you choose.

```ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "Library handbook" },
  typescriptReferences: [
    { source: "src/loan.ts", title: "Lending API", route: "/reference/loans/" },
  ],
} satisfies StatoConfig
```

## Read the result

Add `[Lending API](/reference/loans/)` to `content/index.md`. Run `npm run build` and `npm run preview`, then follow **Lending API**. Find `loanDays` and check its parameter, return type and description. Rebuild after changing the signature. See the [generated Greeting API](/reference/greeting/) for an example with JSDoc code samples.

Stato reads the selected source through the Effect docgen parser without evaluating the module. Use Markdown links in JSDoc descriptions. Raw HTML and JSDoc inline link tags produce build errors. Keep the library’s own type check in CI. To check code that readers copy, [enable verification for selected examples](./verified-examples.md).
