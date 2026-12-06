---
title: Document configuration with a Schema
description: Show operators the fields and accepted values in schema-backed Effect configuration.
---

An operator configuring pagination needs to know whether a page size of 500 is valid. If your application uses `Config.schema`, publish the Schema you pass to it. The [reader settings reference](@ref/schema:ReaderSettings#field-pageSize) shows the range of 1 to 100 directly from the definition.

## Export the Schema used by the application

With [reference support installed](./effect-references.md#install-reference-support), use your existing settings module or save this example as `settings.ts` in the docs project:

```ts
import { Config, Schema } from "effect"

export const ReaderSettings = Schema.Struct({
  pageSize: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
  enableSearch: Schema.Boolean,
})

export const readerConfiguration = Config.schema(ReaderSettings, "reader")
```

## Publish the accepted values

Select the exported Schema in `references.ts` and set `references: "references.ts"` in `stato.config.ts`.

```ts
import type { References } from "stato-docs/references"
import { ReaderSettings } from "./settings.js"

export default {
  schemas: [{ name: "ReaderSettings", schema: ReaderSettings }],
} satisfies References
```

Add `::Schema{ref="schema:ReaderSettings"}` on its own line in an operator guide. Run `npm run build` and open the guide in preview. The field table shows both settings and the bounds on `pageSize`.

Document how your deployment supplies each setting in the surrounding guide. The reference describes the retained Schema. It cannot infer environment-variable names, runtime values or defaults supplied by other Config combinators.
