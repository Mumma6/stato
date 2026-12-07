# Stato Docs infrastructure

This private workspace manages hosting for Stato's own documentation. The Alchemy stack serves `apps/docs/dist/` as Cloudflare Workers Static Assets. Directory routes keep their trailing slashes, and unknown routes use the generated `404.html` with HTTP status 404. The site is at [Stato Docs](https://stato-docs.moarte6.workers.dev/). Cloudflare serves these static files on Workers Free. [Static asset pricing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)

The framework's [static publishing guide](https://stato-docs.moarte6.workers.dev/guides/publishing/) applies to consumer sites on any compatible host.

## Verify the build locally

From the repository root:

```sh
pnpm --filter @stato/documentation-infrastructure typecheck
pnpm --filter @stato/documentation-infrastructure build:site
pnpm --filter @stato/docs preview
```

Check `/`, `/guides/getting-started/`, `/search/` and an unknown route. The build and type check require no Cloudflare credentials.

## Plan and release

Run production commands from a reviewed commit on the protected `main` branch. Both commands build the site and execute the checkout's Alchemy program with your local profile. Build contributions in a checkout without Cloudflare credentials. Keep the production profile and local state on the maintainer's machine.

Alchemy uses its own Cloudflare profile. To connect it for the first time, run `pnpm --filter @stato/documentation-infrastructure exec alchemy profile edit --add Cloudflare`. Select the Cloudflare account that will host the site. From the repository root, review the production plan:

```sh
pnpm --filter @stato/documentation-infrastructure plan
```

The command builds the site and shows the changes to the production Worker. Apply them with:

```sh
pnpm --filter @stato/documentation-infrastructure run deploy
```

For a release, set `STATO_DOCS_RELEASE` to the verified npm version when running the build and deployment commands. Open `/stato-site.json` and check that `release.channel` is `release` and `release.version` matches npm. Omitting the variable produces the main-branch preview label.

Run the same route checks on the returned URL after deployment. Keep Alchemy's local `.alchemy/` state and use the same production configuration and Cloudflare profile for subsequent deployments.

Alchemy and its Cloudflare provider are pinned to the same v2 beta in the pnpm catalog. [Alchemy static assets](https://alchemy.run/cloudflare/compute/workers/#serve-static-assets) · [Local state](https://alchemy.run/state-store/#local-state)
