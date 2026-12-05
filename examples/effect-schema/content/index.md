---
title: Configure a project
description: Choose a project name, visibility and optional notifications.
---

Use the [project settings reference](@ref/schema:ProjectSettings) to see the accepted values. A private project with notifications disabled can look like this:

```json
{
  "name": "Studio notes",
  "visibility": "private",
  "notifications": false
}
```

## Try your settings

Change the fields and choose **Validate input**. Try a one-character name to see the schema's validation message.

::Schema{ref="schema:ProjectSettings" explore="true"}
