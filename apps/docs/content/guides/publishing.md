---
title: Publishing static output
description: Preview your finished site, put it online and share a link with your readers.
order: 4
---

## Build and preview

When you are ready to share your site, open a terminal in your site directory and run:

```sh
npm run build
npm run preview
```

Build validates configuration, routes, local links, anchors, assets and publication, then writes complete HTML/CSS and optional browser assets to `dist/`. If the explicit verification gate is enabled, selected examples must pass first. A failed build exits nonzero.

Preview serves that existing output on port 4173. It does not rebuild content edits. Rebuild and restart preview after changing the site. Dev is for authoring; preview is for checking the production result.

## Put your first site online

The preview address works on your own computer. To get an address for other people, publish the built `dist/` folder. If your team already hosts websites, use its usual static host. For a host that builds from your repository, set the build command to `npm run build` and the publish directory to `dist`, relative to your Stato project.

Use a host build environment that meets the [Node.js requirement](./compatibility.md) and installs development dependencies, including the `stato` executable. Readers only need the resulting static files.

For a starter site, you can also upload the folder in your browser:

1. After the build succeeds, open your project folder. Inside `dist/` you should see `index.html`.
2. Open [Netlify Drop](https://app.netlify.com/drop) and drag **only the `dist` folder** into the upload area. Netlify gives the site a web address. [Netlify's upload instructions](https://docs.netlify.com/deploy/create-deploys/#drag-and-drop)
3. Open that address in a private browser window. Follow a link to a second page and refresh it. Share that address with a reader once both pages open.

To update a manual upload, rebuild and upload the new `dist/` folder to the same project. If your site will live under a path like `/docs/`, [set its base](#serve-the-output-at-its-base) before building.

## Publish at least one page

Production excludes drafts from HTML, navigation, search, JSON exports and the sitemap. At least one Markdown page or generated reference must remain published. If everything is a draft, set `draft: false` on a page you want to publish, or keep using dev while authoring. Stato never publishes a draft automatically to fill an empty site.

## Serve the output at its base

Generated files are portable. Serve the contents of `dist/` from any compatible static host with directory-index support. There is no required database, framework server, account or provider adapter.

For a site mounted at `/docs/`, set `base: "/docs/"` before building. The output files stay inside `dist/`; they do not move into a nested `dist/docs/` directory:

| File                    | URL when mounted at `/docs/`       |
| ----------------------- | ---------------------------------- |
| `dist/index.html`       | `/docs/`                           |
| `dist/guide/index.html` | `/docs/guide/`                     |
| `dist/guide/index.md`   | `/docs/guide/index.md`             |
| `dist/llms.txt`         | `/docs/llms.txt`                   |
| `dist/stato.css`        | `/docs/stato.css`                  |
| `dist/404.html`         | Your host's missing-page response. |

Navigation, CSS, local links and generated downloads include the base. Configure your host to mount the files at that path. A site without a root document still has its selected page routes; it does not gain an automatic root redirect.

## Public assets and generated downloads

Files in `public/` are copied to the output root. For example, `public/images/logo.svg` becomes `/images/logo.svg`, with the configured base applied to site-local Markdown links.

Public HTML and `stato.css` cannot replace generated files. Selected HttpApi/RPC references reserve their JSON download paths. A configured sitemap also reserves `sitemap.xml`. Rename colliding assets rather than overwriting framework output.

For [published Markdown](./reading.md#read-a-page-as-markdown), serve `.md` files with `Content-Type: text/markdown; charset=utf-8` and `llms.txt` with `text/plain; charset=utf-8`. Some hosts default unknown extensions to `application/octet-stream`, which can make **View Markdown** download the file. Check the headers for a published page with `curl -I https://example.com/docs/guide/index.md` and set the MIME mapping on your host if needed.

## Missing pages

The build includes a `404.html` that works without scripts with links back to a real published page and, when enabled, local search. It is not a document and is excluded from navigation, search results and the sitemap. Dev and preview use it with HTTP status 404 for unknown addresses.

Configure your static host to use `404.html` for missing URLs with status 404. Hosting providers differ; copying the file alone does not configure every server. A direct request to `/404.html` is an ordinary request for an existing file and normally returns 200.

## Canonical URLs and sitemap

Set `site.url` to the public HTTP(S) origin when you know it; use `base` for any path prefix. Stato then emits absolute canonical URLs and `sitemap.xml` from the published document index. Search, 404 and drafts are excluded; drafts/search use noindex metadata.

Without `site.url`, no origin is invented and no sitemap is emitted. See [configuration](./configuration.md#deployment-base) for a complete example.

## Check the reader experience

Before sharing output, inspect a production preview in mobile and desktop widths, in light and dark mode and with JavaScript disabled. Check that readers can still follow links and open the page directory. Then check the optional browser interactions you use, including [search](./reading.md#local-search). For script-free HTML, set `search: false` and `enhanceContent: false`.

Upload the built files using your host’s static-site workflow. See [troubleshooting](./troubleshooting.md#missing-pages-after-hosting) if local output works but hosted paths do not.

## Vercel workspace example

For a project with `apps/docs` as its Vercel Root Directory, use this project configuration. Adjust the package names and workspace build command to build your contract dependencies before docs.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "installCommand": "cd ../.. && pnpm install --frozen-lockfile",
  "buildCommand": "cd ../.. && pnpm --filter example-docs... build",
  "outputDirectory": "dist",
  "trailingSlash": true,
  "redirects": [
    { "source": "/", "destination": "/docs/introduction/", "permanent": false }
  ],
  "headers": [
    {
      "source": "/:path*/index.md",
      "headers": [{ "key": "Content-Type", "value": "text/markdown; charset=utf-8" }]
    }
  ]
}
```

Enable source access outside the chosen Root Directory when the build reads workspace packages. Use Vercel's directory indexing for `dist/<route>/index.html`. Avoid a wildcard fallback to the home page so that missing documents and assets return HTTP 404. Vercel serves the static asset types, including CSS, SVG and JSON. The explicit Markdown header makes the UTF-8 media type predictable.

With `base: "/"` and sources under `content/docs/`, Vercel can serve the entire `dist` directory at the origin. With `base: "/docs/"`, build normally and stage the output under a `docs/` subdirectory of the host's publish directory, or use a host routing layer that mounts the output there. In the mounted case the root entry redirect and Markdown MIME rules must refer to the public `/docs/` paths.

Use `curl -I` on a direct document address and a missing page and asset. Open both the old and canonical heading links in a browser with JavaScript disabled. A URL fragment never reaches the host, so leave the redirect destination fragment-free and verify that the browser carries the original fragment through slash normalization. [Vercel monorepos](https://vercel.com/docs/monorepos) · [Vercel project configuration](https://vercel.com/docs/project-configuration)

## Review a migration preview

Build the new site and start its local preview. From your Stato project, compare
the saved routes and fragments to the new inventory. Use the origin printed by
preview, without the deployment base. This example uses a site built at
`/manual/` and an old route aliased to a new guide.

```sh
npx stato check-urls previous-bookmarks.json --exceptions exceptions.json \
  --preview-origin http://localhost:4173 --json > migration-preview.json
```

Omit `--exceptions` if you have no accepted exceptions. Use
`--preview-report` for root-relative destinations without a preview origin.
The report lists each baseline address, its fragment status, any suggested
destination and each configured alias. An accepted exception stays visible.
An unaccepted missing address still exits with an error after writing the
report.

On that same preview, check one preserved route, one missing route and one
published Markdown file. Replace the sample paths with entries from your report.

```sh
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:4173/manual/old/
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:4173/manual/missing/
curl -sSI http://localhost:4173/manual/guide/index.md
```

Expect 200 for a static alias, 404 for an unknown route and a
`text/markdown` content type for the Markdown file. Open
`http://localhost:4173/manual/old/#setup` in a browser with JavaScript disabled
and check that the correct heading receives the fragment. Repeat against your
host’s preview before release. The report identifies aliases as static copies.
Verify HTTP redirects separately on the host if you configure them.
