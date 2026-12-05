/** Native clipboard boundary shared by static articles and Effect UI components. */
export const copyFeedback = {
  idle: { label: "Copy", announcement: "" },
  copied: { label: "Copied", announcement: "Code copied." },
  failed: { label: "Copy", announcement: "Copy failed. Select and copy the code manually." },
} as const

export const writeClipboard = (value: string): Promise<void> => {
  if (!navigator.clipboard) {
    return Promise.reject(new Error("Clipboard is unavailable in this browsing context."))
  }

  return navigator.clipboard.writeText(value)
}

/** A plain code fence needs one native button. The readable source is already in the document. */
export const enableCopyControls = (container: ParentNode) => {
  container.querySelectorAll<HTMLElement>("[data-stato-copy]").forEach((host) => {
    if (host.firstElementChild !== null) {
      return
    }

    const control = host.ownerDocument.createElement("div")
    const button = host.ownerDocument.createElement("button")
    const status = host.ownerDocument.createElement("span")

    control.className = "stato-copy-control"
    button.type = "button"
    button.setAttribute("aria-label", "Copy code")
    status.setAttribute("role", "status")
    status.setAttribute("aria-live", "polite")

    const show = (state: keyof typeof copyFeedback) => {
      button.textContent = copyFeedback[state].label
      status.textContent = copyFeedback[state].announcement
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
