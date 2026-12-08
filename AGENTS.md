# Working on Stato

Run pnpm from the repository root. Read the local product, architecture and roadmap notes when available before adding a feature. Core, docgen, UI, Vite integration, CLI, the basic example and Stato docs contain executable TypeScript. Theme exports the shared CSS stylesheet. The CLI uses native effect/cli and delegates build/server behavior to Vite; do not duplicate compilation in commands.

Keep internal maintainer notes in the ignored root `docs/` directory. Public documentation lives in `apps/docs/`, and public guides and READMEs should link only to files available in a clean checkout.

Keep Stato's deployment configuration and provider dependencies in `infrastructure/documentation`. The docs app builds the same static artifacts for local use and Cloudflare. See [the deployment workspace](infrastructure/documentation/README.md) for its commands.

## Assigned roadmap tasks

When assigned a task, read its entire file in `docs/roadmap/`, this file and the applicable repository skills. Use `docs/roadmap/ROADMAP.md` to verify the current status of each dependency. Read the completion record for any research gate before starting its implementation branch. If a separate checkout lacks the ignored plan, obtain the assigned file and the relevant dependency decisions from the maintainer workspace.

Inspect the referenced source, tests and public consumer path. Reconcile any work already delivered with the task's acceptance criteria. Set the task and its index row to In progress, then implement only the assigned scope. For research, record the evidence, decision and reopening condition in the task. Record a blocked prerequisite or deferred branch in both places.

Run the task's validation and the repository checks applicable to the change. When every acceptance criterion is satisfied, check the boxes, add a dated completion record with commands, results, decisions and limits, and mark the task and index row Done. Update the roadmap's next assignment to the first ready task. Report any remaining concerns and distinguish local or packed evidence from a released capability.

## Editorial standards

- Lead with “Documentation that understands Effect.” Explain what the reader can build. Markdown is enough for any project. Effect applications can generate technical references from definitions they already maintain.
- Write for the person doing the task. Help a new author publish a first page, an application developer connect a contract, a library maintainer expose an export, or a migrating team preserve a bookmark. Give an agent the same prerequisites and success checks. Point it to the release manifest and Markdown index.
- Use _guide_ for authored Markdown and _reference_ for a generated page. Use Effect’s names in code and prose (Schema, HttpApi, RPC). Distinguish encoded input from decoded values, OpenAPI from OpenRPC, and selected example checks from ordinary code fences.
- Give each page one job. A tutorial takes a reader to an observable result. A how-to starts with an existing project and solves one problem. An explanation answers why. A reference records exact fields, defaults, inputs and limits. Link to the next task and keep old routes and heading IDs usable.
- Use direct verbs, named controls and concrete results. Replace internal milestones, “native” as a benefit, generic praise and lists of implementation details with an example of what changes for the reader. Include a limit where it affects a decision.
- For copyable examples, name the working directory, files, dependencies and versions. Select existing application definitions, show the smallest complete change, then tell the reader how to check it. Label illustrative data and placeholders. Prefer a source-backed example when a working project already demonstrates the behavior.
- Before claiming support, exercise the public import or CLI from the released package in an isolated project. Distinguish the npm release, local preview and optional tooling. Describe an experimental integration with its tested versions, opt-in and limits. Keep planned work in maintainer notes.
- Review titles, descriptions, CLI help, READMEs and HTML and Markdown output together. Check the URL inventory, mobile reading order and both color schemes when changing navigation or first impressions.

## Package boundaries

- Core owns renderer-independent data and validation. Search and docgen may consume core. Keep DOM, Vite, theme and all Effect UI imports out of these three packages, including type-only imports.
- Put shared presentation in `packages/ui`, visual defaults in `packages/theme`, and compilation or prerender integration in `packages/vite` when the corresponding feature lands. Develop framework components in UI. Stato docs demonstrate the components through the actual consumer pipeline. Keep component fixtures and native interaction/hydration tests in packages/ui/test; do not add a parallel preview app without a concrete unmet need.
- Keep each workspace private. Use `workspace:*` for local dependencies. Add exact third-party versions to the pnpm catalog and use `catalog:` in package manifests. Commit the lockfile with dependency changes.
- Add an export, build task or dependency when it has a caller.
- Keep standalone examples under `examples/` with published consumer dependencies. Verify them in a temporary directory outside the workspace. The basic workspace remains the repository's Markdown fixture.

## TypeScript and Effect

Use [.agents/skills/stato-effect/SKILL.md](.agents/skills/stato-effect/SKILL.md) for all TypeScript work throughout this repository. This applies to every package under packages/, every app, examples, tests, configuration and future TypeScript tooling, including pure domain code. Read it before creating, reviewing or refactoring that code.

- Model external input as `unknown`. Decode it with Schema at the boundary, derive domain types from the schema and carry source information into typed failures. Keep collections and models readonly where practical.
- Prefer pure functions and composition. Use tagged unions for alternatives and handle every variant. Keep strict and exact optional property checks enabled. Avoid `any`, non-null assertions and casts that bypass a check.
- Use `Effect.gen` to sequence effects and `Effect.fn` for named operations where tracing is useful. Give services to code that needs a replaceable dependency. Supply implementations with Layers and tie acquired resources to a Scope. Launch runtimes at application entry points.
- Before changing Effect code, consult the guide installed with the pin at `packages/ui/node_modules/effect/AGENTS.md`. The shipped examples in that package’s `ai-docs/src/90_ui/` directory cover component basics, entry modules, rendering and testing. Check exported signatures in the same installation. [Upstream contributor conventions](https://github.com/Effect-TS/effect/blob/effect%404.2.1/.agents/AGENTS.md)
- Use the public `effect/ui` model, messages, update and view APIs directly. Keep DOM side effects out of views. For a stateful UI change, test what a reader can see or do through a named control. Verify static rendering, browser hydration and keyboard interaction when upgrading Effect.

## Readability and file structure

Use explicit blocks and returns for arrow functions and braces for all conditionals; lint enforces these conventions. Leave blank lines between logical blocks, declarations and returns. Spell out names in identifiers, files, directories and workspaces, such as `infrastructure` and `configuration`. Preserve established protocol names and names imposed by dependencies. Aim for focused implementation files around 100–300 lines, while keeping small models and export entry points small. Prefer Schema classes for meaningful domain models and Context.Service classes with Layers for replaceable behavior. Keep pure calculations as functions; avoid artificial service wrappers. The repository Effect skill contains the shared conventions for every workspace.

## Verification

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm check
pnpm test
```

For a focused test use `pnpm --filter @stato/core test` or `pnpm --filter @stato/ui test`. Vite integration tests start a localhost server and verify watcher cleanup. Root `pnpm dev` starts only docs. After a UI or Vite change, run `pnpm dev`, open the printed URL and inspect the shared DocumentPage, including Markdown typography, code and keyboard navigation. For packaging changes repeat the interaction with the built preview. Use `pnpm dev:docs` to dogfood the same consumer API in Stato’s own documentation and explicitly run `pnpm --filter @stato/basic dev` to inspect the public consumer example. For generated documentation, run `pnpm --filter @stato/basic preview` after building, then inspect `/` and `/guide/` in light/dark mode and a mobile viewport. Output must remain readable without JavaScript. Content enhancement and search scripts are optional; use enhanceContent: false and search: false for script-free HTML. Update the roadmap and status descriptions when a milestone becomes usable.

For CLI changes, verify a generated project outside the monorepo with install, typecheck and build, plus dev reload and scoped shutdown. `pnpm stato` runs the built workspace CLI and links starters to the checkout by default. The published `stato-docs` CLI pins its own version in generated starters. `init --packages` is the explicit local archive path. Obtain authorization before publishing or deploying. Do not silently add installation, Git initialization or overwrite behavior to init.
