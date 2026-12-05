import { Data, Match, SemVer } from "effect"
import { registryPackageName } from "./InstalledPackage.js"
import { archiveName, bundleOverrides, type LocalPackageBundle } from "./LocalPackageBundle.js"

export type ProjectPackages = Data.TaggedEnum<{
  Linked: {
    readonly cli: string
    readonly core: string
    readonly typescript: string
  }
  Archives: {
    readonly bundle: LocalPackageBundle
  }
  Registry: {
    readonly version: string
    readonly typescript: string
  }
}>

export const ProjectPackages = Data.taggedEnum<ProjectPackages>()

export const installationFor = Match.type<ProjectPackages>().pipe(
  Match.tagsExhaustive({
    Linked: (packages) => {
      return {
        configurationPackage: "@stato/core",
        referenceSetup:
          "Optional Effect integrations use explicitly installed adapters; see Stato’s Effect integration guide.",
        files: [],
        devDependencies: {
          "@stato/cli": `link:${packages.cli}`,
          "@stato/core": `link:${packages.core}`,
          typescript: `link:${packages.typescript}`,
        },
        recovery:
          "Keep the original Stato checkout installed and built. This local starter uses absolute links to that checkout; moving or deleting it breaks the development setup.",
        status:
          "Stato's packages are private and this starter links to the checkout that created it. No public npm package name is assumed. The source project is not portable to another machine without updating those links. Static output in `dist/` is independent of them.",
      }
    },
    Archives: ({ bundle }) => {
      return {
        configurationPackage: "@stato/core",
        referenceSetup:
          bundle.references === undefined
            ? "This bundle is Markdown-only. For static Effect references, obtain a compatible bundle prepared with --references. Ordinary Markdown needs no reference adapter."
            : `The static reference adapter is included as an uninstalled archive. Enable it explicitly from this project:

\`\`\`sh
pnpm add -D file:./.stato/packages/${archiveName("docgen", bundle)} effect@${SemVer.format(bundle.references.effect)}
\`\`\`

Select existing definitions in references.ts and set references in stato.config.ts. Typecheck the added modules in your tsconfig include list. Schema/HttpApi/RPC reading needs no browser registry, running API or official docgen/doctest tool. Those tools and interactive controls remain separate opt-ins.`,
        files: [{ name: ".npmrc", content: "auto-install-peers=false\n" }],
        devDependencies: {
          "@stato/cli": `file:./.stato/packages/${archiveName("cli", bundle)}`,
          "@stato/core": `file:./.stato/packages/${archiveName("core", bundle)}`,
          typescript: SemVer.format(bundle.typescript),
        },
        pnpm: { overrides: bundleOverrides(bundle) },
        recovery:
          "Keep .stato/packages/ with this project: it contains the compatible local package archives. Restore missing archives from the original trusted bundle before reinstalling.",
        status:
          "This project carries private Stato package archives in `.stato/packages/`. Keep that directory when copying or sharing the project. Its relative package dependencies do not require a checkout or the original bundle directory. Installation still needs the declared third-party packages from a registry or populated package cache. No public Stato npm release is assumed. Static output in `dist/` is independent of the archives.",
      }
    },
    Registry: ({ version, typescript }) => {
      return {
        configurationPackage: registryPackageName,
        files: [],
        devDependencies: { [registryPackageName]: version, typescript },
        recovery: "Run your package manager's install command again in this directory.",
        referenceSetup:
          "Stato reads Schema, HttpApi and RPC definitions from your app. Export a selection from references.ts using the References type from stato-docs/references, then set references in stato.config.ts.",
        status: `This project installs ${registryPackageName}@${version} from the npm registry. Its static output in dist/ can be served by any compatible static host.`,
      }
    },
  }),
)
