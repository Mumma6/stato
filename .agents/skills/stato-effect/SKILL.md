---
name: stato-effect
description: Apply Stato Effect 4 conventions when writing, reviewing or refactoring TypeScript in core, UI, Vite integration, apps, examples and tests. Covers pure collections, matching, Schema boundaries, typed failures and scoped resources.
---

# Stato Effect conventions

Read AGENTS.md for ownership. Consult the private architecture notes when present. Consult the installed effect/AGENTS.md, source and ai-docs before choosing migration-sensitive APIs. Use the catalog pin.

## Structure and readability

Use explicit arrow-function blocks with `return`, and braces around every conditional body. Separate declarations, control-flow blocks and return statements with blank lines. Keep related imports together and separate top-level declarations. Prefer descriptive names such as `document`, `fileSystem`, `Array` and `tableOfContents` over abbreviations such as `d`, `fs`, `Arr` and `toc`. Standard platform and protocol names remain appropriate.

Biome owns formatting, lint and import organization. Use `pnpm check` and `pnpm check:fix`; Prettier and Oxlint have been removed. Keep two-space indentation, double quotes, optional semicolons and a 100-column width. Preserve logical blank lines. Enable Markdown frontmatter parsing and preserve embedded snippets so formatting cannot alter example contracts. Renderer-independent import restrictions apply to core, search and docgen, including type-only imports.

Aim for focused implementation files of roughly 100–300 lines. Smaller models and entry points are welcome; never pad a file to reach a minimum. Split by responsibility before introducing unrelated helpers or a generic utilities folder. Keep public index files as exports rather than implementations.

Prefer Schema classes for domain values with meaningful identity or behavior, tagged Schema classes for alternatives and failures, and Context.Service classes with Layers for replaceable behavior. Services own operations and dependencies; pure transformations stay pure. Do not introduce inheritance hierarchies, empty wrappers or one service per function merely to increase class usage. Keep resource lifetimes scoped and dependencies explicit.

## Pure code

Keep pure work synchronous and compose with pipe. Prefer Effect Array, Record, Iterable, Option, Result and Match operators to imperative loops and custom result types. Use immutable HashMap and HashSet for indexes and membership, and Array.reduce/mapAccum for accumulation. Do not use imperative loops, mutable collection builders, native Map/Set, async/await or Promise chains for Stato workflows or test orchestration. Use Effect.forEach for effectful traversal and Array.forEach for synchronous foreign side effects. Workflow state belongs in Ref or SynchronizedRef, allocated per session. Keep native CSS, declarative configuration objects and upstream component builders in their own native form; do not wrap a pure calculation in Effect just to run it immediately.

Use Match.tagsExhaustive for closed vocabularies. Use Result.match, Option.match and their guards for library data types. Construct tagged values with Data.taggedEnum, Data.TaggedError or Schema tagged constructors. Preserve typed errors instead of matching messages or inspecting discriminator fields manually.

## Effects and boundaries

Define reusable operations with Effect.fn and sequence them through Effect.gen. Keep filesystem access, validation, configuration loading and compilation lazy until the Vite hook, process, request or browser boundary runs them. Promise-based framework hooks and polling callbacks are explicit execution boundaries. Tests themselves use it.effect and yield*; resources belong to the test Scope. Wrap individual foreign operations with Effect.try or tryPromise and retain source, operation and cause where relevant.

Use Schema for unknown inputs and infer domain types. Preserve accepted metadata, routes and defaults when refactoring. Expected failures belong in tagged error channels. Recover only where the caller owns a policy, such as retaining the last valid dev snapshot while displaying the failure.

Use Context.Service and Layer for genuine replaceable dependencies. Reuse the official FileSystem service. Pure transformations need no service. Scope owns watchers and fibers through acquireRelease and scoped finalization. Use Queue and Deferred for notifications and readiness. Compose Layers before providing them. Execute Effects at explicit application boundaries.

## Rendering and future sources

Component definitions live in packages/ui and use native effect/ui APIs. Let its runtime own component models, Commands and Subscriptions. Theme owns CSS. Core, search and docgen remain independent of DOM, Markdown ASTs and Effect UI. Apps compose shared components, fixtures and runtime entry points.

Use the shared upstream Markdown island schemas for parsing and rendering. Keep build-time syntax highlighting in Vite, with portable token data in UI. Progressive browser entry points may discover and mount components; views stay pure. Static content must remain readable without JavaScript. Example verification is explicit and production-only: reuse official doctest/Vitest tooling, select exact modules before execution and scope child processes. Never execute production services for reference extraction.

Authored and generated documents share core facts and publication rules. Add actual official Schema, HttpApi and RPC tooling when its milestone lands. Keep definition inspection separate from production service execution.

## Verification and development

Use @effect/vitest for scoped Effects and native UI Scene/SSR utilities. Test behavior and failure recovery. Run root build, typecheck, lint, format:check and test after a broad refactor.

Run pnpm dev from the root to start only docs. Keep examples/basic as an executable public example; run it explicitly with pnpm --filter @stato/basic dev when needed. Turborepo streams named logs to the terminal. Docs provide real visual dogfooding; packages/ui/test owns isolated component, interaction and hydration fixtures. Do not recreate a standalone playground without a distinct unmet need. Root examples/ contains public consumer projects; apps/docs/fixtures contains internal reference-generation definitions. All workspaces follow this skill through AGENTS.md.

## Review checklist

- Does this apply to every changed package, app, example, test and TypeScript configuration?
- Are pure transformations expressed with Effect collections and exhaustive matching, without mutable accumulation?
- Are inputs decoded with Schema and failures retained in typed channels?
- Do workflow resources and background fibers have a Scope and finalizers?
- Is runtime execution confined to an entry point or foreign callback?
- Have behavior, publication rules, rendering compatibility and development reload recovery been verified?
