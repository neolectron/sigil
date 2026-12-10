/** @jsxImportSource react */
import { Dialog, Tabs } from "@sigil/kit"
import { normalizeProps, useMachine, useSignal } from "@sigil/react"
import { useState } from "react"
import { clicks, parity } from "./clicks.ts"

const sections = ["profile", "danger"] as const

const Counter = () => {
  const count = useSignal(clicks)
  return (
    <p>
      <button type="button" onClick={() => clicks.update((n) => n + 1)}>
        Clicked {count} times ({useSignal(parity)})
      </button>{" "}
      <button
        type="button"
        onClick={() => {
          clicks.set(0)
        }}
      >
        Reset
      </button>
    </p>
  )
}

const DeleteDialog = () => {
  const [deleted, setDeleted] = useState(false)
  const dialog = Dialog.connect(
    useMachine(Dialog.machine, { autoCloseMs: 10_000 }),
  )
  return (
    <>
      <button {...normalizeProps(dialog.trigger())}>
        {deleted ? "Deleted" : "Delete account…"}
      </button>
      <div className="backdrop" {...normalizeProps(dialog.backdrop())} />
      <div className="dialog" {...normalizeProps(dialog.content())}>
        <h2 {...normalizeProps(dialog.title())}>Delete account?</h2>
        <p {...normalizeProps(dialog.description())}>
          Escape, a click outside or 10 seconds closes this dialog. Tab stays
          inside.
        </p>
        <button
          type="button"
          onClick={() => {
            setDeleted(true)
            dialog.setOpen(false)
          }}
        >
          Delete
        </button>
        <button {...normalizeProps(dialog.closeTrigger())}>Cancel</button>
      </div>
    </>
  )
}

export const App = () => {
  const tabs = Tabs.connect(useMachine(Tabs.machine, { values: sections }))
  return (
    <main>
      <h1>sigil kit, drawn by React</h1>
      <Counter />
      <section {...normalizeProps(tabs.root())}>
        <div className="tabs" {...normalizeProps(tabs.list())}>
          <button {...normalizeProps(tabs.trigger("profile")())}>
            Profile
          </button>
          <button {...normalizeProps(tabs.trigger("danger")())}>
            Danger zone
          </button>
        </div>
        <div {...normalizeProps(tabs.content("profile")())}>
          <p>
            Arrow keys, Home and End move between tabs. The machines are the
            same ones the sigil DOM example uses.
          </p>
        </div>
        <div {...normalizeProps(tabs.content("danger")())}>
          <DeleteDialog />
        </div>
      </section>
    </main>
  )
}
