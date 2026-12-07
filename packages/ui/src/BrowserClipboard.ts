import type { CopyMessages } from "@stato/core"

/** Native clipboard boundary shared by static articles and Effect UI components. */
export const englishCopyMessages: CopyMessages = {
  copy: "Copy",
  copyCode: "Copy code",
  copied: "Copied",
  codeCopied: "Code copied.",
  codeCopyFailed: "Copy failed. Select and copy the code manually.",
  copyMarkdown: "Copy Markdown",
  markdownCopied: "Markdown copied.",
  markdownCopyFailed: "Copy failed. Open View Markdown to copy the text manually.",
}

export const copyFeedback = (labels: CopyMessages) => {
  return {
    idle: { label: labels.copy, announcement: "" },
    copied: { label: labels.copied, announcement: labels.codeCopied },
    failed: { label: labels.copy, announcement: labels.codeCopyFailed },
  }
}

const readCopyMessages = (container: ParentNode): CopyMessages => {
  const descriptor = container
    .querySelector("[data-stato-enhancement-messages]")
    ?.getAttribute("data-stato-enhancement-messages")

  try {
    const parsed: unknown = JSON.parse(descriptor ?? "{}")
    const overrides: unknown =
      parsed && typeof parsed === "object" && "copy" in parsed ? parsed.copy : undefined

    if (overrides && typeof overrides === "object") {
      const labels = { ...englishCopyMessages }
      for (const key of Object.keys(englishCopyMessages) as Array<keyof CopyMessages>) {
        const value: unknown = Object.getOwnPropertyDescriptor(overrides, key)?.value
        if (typeof value === "string" && value.trim() !== "") {
          labels[key] = value
        }
      }
      return labels
    }
  } catch {
    return englishCopyMessages
  }

  return englishCopyMessages
}

export const writeClipboard = (value: string): Promise<void> => {
  if (!navigator.clipboard) {
    return Promise.reject(new Error("Clipboard is unavailable in this browsing context."))
  }

  return navigator.clipboard.writeText(value)
}

/** A plain code fence needs one native button. The readable source is already in the document. */
export const enableCopyControls = (container: ParentNode) => {
  const labels = readCopyMessages(container)
  const feedback = copyFeedback(labels)

  container.querySelectorAll<HTMLElement>("[data-stato-copy]").forEach((host) => {
    if (host.firstElementChild !== null) {
      return
    }

    const control = host.ownerDocument.createElement("div")
    const button = host.ownerDocument.createElement("button")
    const status = host.ownerDocument.createElement("span")

    control.className = "stato-copy-control"
    button.type = "button"
    button.setAttribute("aria-label", labels.copyCode)
    status.setAttribute("role", "status")
    status.setAttribute("aria-live", "polite")

    const show = (state: keyof typeof feedback) => {
      button.textContent = feedback[state].label
      status.textContent = feedback[state].announcement
    }

    show("idle")
    button.addEventListener("click", async () => {
      button.disabled = true
      show("idle")

      try {
        await writeClipboard(host.dataset.statoCopy ?? "")
        show("copied")
      } catch {
        show("failed")
      } finally {
        button.disabled = false
      }
    })

    control.append(button, status)
    host.append(control)
  })
}

/** Leave the Markdown link usable when scripts or clipboard access are unavailable. */
export const enableMarkdownCopy = (container: ParentNode) => {
  const labels = readCopyMessages(container)

  container.querySelectorAll<HTMLElement>("[data-stato-copy-markdown]").forEach((host) => {
    const link = host.querySelector<HTMLAnchorElement>('a[type="text/markdown"]')

    if (link === null || host.querySelector("button") !== null) {
      return
    }

    const control = host.ownerDocument.createElement("span")
    const button = host.ownerDocument.createElement("button")
    const status = host.ownerDocument.createElement("span")

    control.className = "stato-copy-control"
    button.type = "button"
    button.textContent = labels.copyMarkdown
    status.setAttribute("role", "status")

    button.addEventListener("click", async () => {
      button.disabled = true
      status.textContent = ""

      try {
        const clipboard = navigator.clipboard

        if (!clipboard) {
          throw new Error("Clipboard is unavailable.")
        }

        const markdown = fetch(link.href, { mode: "same-origin" }).then((response) => {
          if (
            !response.ok ||
            /^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(
              response.headers.get("content-type") ?? "",
            )
          ) {
            throw new Error("Published Markdown is unavailable.")
          }

          return response.text()
        })

        if (typeof ClipboardItem === "function" && typeof clipboard.write === "function") {
          // Start the clipboard write during the click, before the network response arrives.
          const payload = markdown.then((text) => {
            return new Blob([text], { type: "text/plain" })
          })
          const item = new ClipboardItem({ "text/plain": payload })
          await Promise.all([payload, clipboard.write([item])])
        } else {
          await writeClipboard(await markdown)
        }

        status.textContent = labels.markdownCopied
      } catch {
        status.textContent = labels.markdownCopyFailed
      } finally {
        button.disabled = false
      }
    })

    control.append(button, status)
    host.append(control)
  })
}
