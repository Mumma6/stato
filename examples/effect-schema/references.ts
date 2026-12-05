import type { References } from "stato-docs/references"
import { ProjectSettings } from "./definitions/project-settings.js"

export default {
  schemas: [
    {
      name: "ProjectSettings",
      title: "Project settings reference",
      route: "/reference/project-settings/",
      schema: ProjectSettings,
      guide: "/",
    },
  ],
} satisfies References
