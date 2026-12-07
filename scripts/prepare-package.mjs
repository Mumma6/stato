import { readdirSync, renameSync, writeFileSync } from "node:fs"
import { join, relative, sep } from "node:path"

// Every TypeScript workspace emits JavaScript and declarations from src into dist.
// Let pnpm pack only current modules, even after switching branches or restoring a build cache.
const sources = readdirSync("src", { recursive: true, withFileTypes: true })
const rules = sources
  .filter((entry) => {
    return entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")
  })
  .flatMap((entry) => {
    const source = relative("src", join(entry.parentPath, entry.name)).split(sep).join("/")
    const module = source.slice(0, -3).replace(/[?*[\]\\]/gu, "\\$&")

    return [`!/${module}.js`, `!/${module}.d.ts`]
  })

const temporary = `dist/.npmignore.${process.pid}`
writeFileSync(temporary, ["*", "!*/", ...rules.sort(), ""].join("\n"))
renameSync(temporary, "dist/.npmignore")
