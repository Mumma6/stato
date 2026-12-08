---
title: Schema references
description: Generate pages and static embeds from existing Effect Schema definitions.
order: 5
---

## Start with a real definition

Stato reads Schema structure through Effect's official representation API. Fields, requiredness, types, descriptions and declared checks become a reference page in the same site as your guides.

Open a terminal in your Stato site directory. If the project does not already declare the supported Effect version, install it:

```sh
npm install -D --save-exact effect@4.2.1
```

If you already have a Schema, use its existing module in the next step. To follow this example in a fresh site, create the `definitions/` directory and save this file as `definitions/person.ts`:

```ts
// definitions/person.ts
import { Schema } from "effect"

export const Person = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1)).annotate({
    description: "The person's display name.",
  }),
  nickname: Schema.optionalKey(Schema.String),
}).annotate({ identifier: "Person" })
```

## Select the page

Create `references.ts` next to `stato.config.ts`:

```ts
// references.ts
import type { References } from "stato-docs/references"
import { Person } from "./definitions/person.js"

export default {
  schemas: [
    {
      name: "Person",
      title: "Person",
      route: "/reference/person/",
      schema: Person,
    },
  ],
} satisfies References
```

Add `references: "references.ts"` to your existing `stato.config.ts`. A minimal configuration looks like this:

```ts
// stato.config.ts
import type { StatoConfig } from "stato-docs"

export default {
  site: { title: "My project" },
  references: "references.ts",
} satisfies StatoConfig
```

Run `npm run dev` and open `/reference/person/` on the printed local address. You should see **Person**, with a required `name` and an optional `nickname`. Editing the entry or its imported definitions rebuilds the reference. Reference-only sites may omit the content directory; production still needs one published document.

`name` supplies the stable selection identity, `title` supplies the page title, and `route` supplies its canonical URL. Optional description, draft, order and guide fields use the same publication rules as Markdown. A guide target must point to a real page; omit it until one exists. The legacy `schemaReferences` config option remains supported, but use `references` for new sites.

The field table shows checks on array items, tuple positions and union members alongside the field that contains them. For example, `Schema.Array(Schema.String.check(Schema.isMinLength(7)))` requires each string to contain at least seven UTF-16 code units. The same rule appears in a guide that embeds the reference. Version 0.1.0 omits this item-level rule.

## Choose the representation

Choose the encoded representation (the default) for someone sending input. Choose `side: "type"` for someone using the decoded value inside the application. For example, a setting defined with `Schema.NumberFromString` accepts a string such as `"42"`. Application code receives the number `42`.

Stato reads structure and annotations; static generation does not decode sample values or run transformations. For decoding transformations, `annotate` metadata belongs to the decoded side. Use Effect’s `Schema.annotateEncoded` when the description is specifically about the encoded input. Stato follows the selected official representation rather than copying metadata or validation rules between the two sides. The introductory string schema has no transformation, so its description is available in both views. Nested fields use dotted paths. Required means required within the containing object. Named and recursive references link to sections on the same page.

The [StatoConfig](/reference/config/) and [PageMetadata](/reference/page-metadata/) pages come from the schemas Stato uses to read its own config and frontmatter. See [where this site's definitions live](./effect-references.md#where-the-examples-on-this-site-come-from).

## Import a Schema from another workspace package

For static Schema references, a contracts package can use Effect 4.1.0 while Stato uses Effect 4.2.1. Import the original Schema and use it directly in the `satisfies References` selection above. Stato checks that the exported value is a Schema and inspects it during the build. This combination is tested for structs, optional fields and string length constraints.

This compatibility applies to static Schema selections. For interactive Schema explorers, HttpApi and RPC, use the Effect version supported by your Stato release. With Stato 0.1.2, align the versions to use `satisfies References` across packages.

## Link and embed

Link to the selected name from Markdown:

```md
[Person](@ref/schema:Person)
```

Or embed its static reading:

```md
::Schema{ref="schema:Person"}
```

The selection must already exist in `references.schemas`. The identity uses its explicit `name`, not its title or annotation identifier. Moving the reference route can keep the stable link intact.

An embed shares the standalone page's reading data and selected representation, links to canonical reference anchors and adds its text to the containing guide's search projection. It needs no JavaScript. Captions do not add duplicate page headings or IDs. Static embeds also work inside callouts, steps, lists and tab panels.

Unknown selections, invalid attributes, authored child content and links to unpublished drafts fail with the owning page and reference. Draft guides are skipped in production; development can preview selected draft schemas.

## Optional reader validation

Skip this section if you only need reference pages. To let a reader try encoded input against the original Schema, register it in a separate browser-safe module:

```ts
// schema-explorers.ts
import { schemaExplorer } from "stato-docs/explorer"
import { Person } from "./definitions/person.js"

export default {
  "schema:Person": schemaExplorer(Person),
}
```

Add `schemaExplorer: "schema-explorers.ts"` to your existing site config, then use:

```md
::Schema{ref="schema:Person" explore="true"}
```

The installed `stato-docs` package includes this helper. Use the same pure definition and selected identity. Only the explicit browser module and its imports are bundled; do not import the full server reference entry into it. The helper requires a decoder without service requirements.

Readers choose **Try this schema**, enter encoded input and submit **Validate input**. Validation runs the original decoder, including its checks and transformations. Strings, numbers, booleans, scalar literal choices, nested objects and optional values receive controls. Arrays, complex unions, opaque declarations and deep/recursive shapes use a labeled JSON editor. NumberFromString receives text even when the static reference shows the decoded type.

### Live example from Stato docs

Try the [Users API request body](@ref/http-api:UsersApi#post-users) below. Choose **Try this schema**, enter `A` as the name and submit. The decoder requires at least two characters. Try again with `Ada`.

::Schema{ref="schema:CreateUser" explore="true"}

The form is optional; the same reference remains readable without JavaScript. `enhanceContent: false` disables the interaction. Interactive Schema directives inside Tabs are not supported; static embeds are.

## Execution and representation limits

Definition imports execute top-level TypeScript, and official inspection may construct lazy schemas. Keep application bootstraps, production Layers and credentials elsewhere. Static reference generation does not invoke decoders, default factories or example values.

Browser validation runs only after submission, with pending controls, Reset, readable failures and a cooperative three-second timeout. Custom checks are trusted code and may have side effects; blocking synchronous work cannot be preempted by that timeout. No decoded result or generated sample is displayed.

Opaque declarations and custom checks expose the structure Stato can read from the Schema. Use the original decoder to check behavior defined by a custom callback.

## Link to an individual field

Follow the link next to a generated field to copy its exact address. For a root field named `retryable`, use `@ref/schema:WorkflowFailure#field-retryable` from Markdown. The address stays the same when you name the root Schema or insert other fields. Named child references and union variants have separate anchors. In an untagged union, keep member order stable when preserving variant bookmarks.

To show encoded and decoded examples side by side in your site, select the same definition twice with distinct names and routes. Set `side: "encoded"` for wire values and `side: "type"` for decoded values. Link both from an explanatory guide. The reference reports structural constraints where they can be inspected and labels opaque runtime checks.
