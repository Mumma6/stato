---
title: CLI and Vite
description: Use local commands for development, static builds and preview.
order: 9
---

## Run the CLI

For this unpublished build, see [local preview](./try-locally.md). After installing Stato, use the scripts from [getting started](./getting-started.md) or call the local executable with `npm exec -- stato`.

| Command         | What it does                                 | Default          |
| --------------- | -------------------------------------------- | ---------------- |
| `stato dev`     | Serve the site and reload after valid edits. | Port 5173        |
| `stato build`   | Check content and generate static files.     | `dist/`          |
| `stato preview` | Serve the existing build.                    | Port 4173        |
| `stato --help`  | Show commands and options.                   | Command overview |

Pass `--help` after a command to see its options. For example, `npm exec -- stato dev --help` lists the development flags.

## Select a root or port

Commands use the current directory by default. To work on another site or choose a port:

```sh
npm exec -- stato dev --root ../my-documentation --port 5180
npm exec -- stato build --root ../my-documentation
npm exec -- stato preview --root ../my-documentation --port 4180
```

Quote paths containing spaces. Servers bind to localhost. Ports are strict: Stato reports an occupied port instead of silently choosing another. Ctrl+C closes the server and watchers.

These commands load the selected root's `stato.config.ts`. They ignore a separate `vite.config.ts` and do not accept arbitrary Vite flags. Content/configuration failures name their source and exit nonzero when building. Development retains the last valid page and recovers after corrections.

## Direct Vite integration

If your site needs a custom Vite configuration, install the plugin and the compatible Vite version:

```sh
npm install -D @stato/vite vite@8.3.8
```

Create `vite.config.ts`:

```ts
import { stato } from "@stato/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [stato()],
})
```

Run Vite directly for that configuration:

```sh
npm exec -- vite
npm exec -- vite build
npm exec -- vite preview
```

`stato({ configFile: "manual.config.ts" })` selects another site config in this direct integration. Keep `stato.config.ts` for normal CLI use. The legacy inline `content` option remains compatible but cannot conflict with `contentDir`.

Continue to [publishing](./publishing.md) or [troubleshooting](./troubleshooting.md).
