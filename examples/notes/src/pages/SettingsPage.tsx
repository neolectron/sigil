import { Dialog, Tabs } from "@sigil/kit"
import { useMachine } from "sigil/machine"
import { signal } from "sigil/signal"

const sections = ["profile", "danger"] as const

export default function SettingsPage() {
  const tabs = Tabs.connect(useMachine(Tabs.machine, { values: sections }))
  const deleted = signal(false)
  const dialog = Dialog.connect(
    useMachine(Dialog.machine, { autoCloseMs: 10_000 }),
  )
  return (
    <section bind={tabs.root}>
      <h1>Settings</h1>
      <div class="tabs" bind={tabs.list}>
        <button bind={tabs.trigger("profile")}>Profile</button>
        <button bind={tabs.trigger("danger")}>Danger zone</button>
      </div>
      <div bind={tabs.content("profile")}>
        <p>
          Arrow keys move between tabs. The behaviour is a machine; this markup
          is just one way to draw it.
        </p>
      </div>
      <div bind={tabs.content("danger")}>
        <button bind={dialog.trigger}>
          {() => (deleted() ? "Deleted" : "Delete account…")}
        </button>
        <div class="backdrop" bind={dialog.backdrop} />
        <div class="dialog" bind={dialog.content}>
          <h2 bind={dialog.title}>Delete account?</h2>
          <p bind={dialog.description}>
            Escape, a click outside or 10 seconds closes this dialog.
          </p>
          <button
            onClick={() => {
              deleted.set(true)
              dialog.setOpen(false)
            }}
          >
            Delete
          </button>
          <button bind={dialog.closeTrigger}>Cancel</button>
        </div>
      </div>
    </section>
  )
}
