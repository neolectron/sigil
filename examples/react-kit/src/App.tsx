/** @jsxImportSource react */
import { Dialog, Tabs } from "@sigil/kit"
import { normalizeProps, useMachine, useSignal } from "@sigil/react"
import { css } from "@sigil/design"
import { useState } from "react"
import { clicks, parity } from "./clicks.ts"

const sections = ["profile", "danger"] as const

const button = css.class({
  backgroundColor: "control",
  color: "text",
  borderWidth: "hairline",
  borderStyle: "solid",
  borderColor: "line",
  borderRadius: "md",
  paddingBlock: "xs",
  paddingInline: "md",
  cursor: "pointer",
  _hover: { borderColor: "edge" },
})

const Counter = () => {
  const count = useSignal(clicks)
  return (
    <p>
      <button
        type="button"
        className={button}
        onClick={() => clicks.update((n) => n + 1)}
      >
        Clicked {count} times ({useSignal(parity)})
      </button>{" "}
      <button
        type="button"
        className={button}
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
  const [setup] = useState(() => Dialog.setup({ autoCloseMs: 10_000 }))
  const dialog = Dialog.connect(useMachine(Dialog.machine, setup), setup)
  return (
    <>
      <button className={button} {...normalizeProps(dialog.trigger())}>
        {deleted ? "Deleted" : "Delete account…"}
      </button>
      <div
        className={css.class({
          position: "fixed",
          inset: 0,
          background: "scrim",
        })}
        {...normalizeProps(dialog.backdrop())}
      />
      <div
        className={css.class({
          position: "fixed",
          top: "half",
          left: "half",
          translate: "center",
          maxWidth: "dialog",
          padding: "xl",
          borderRadius: "xl",
          backgroundColor: "panel",
          boxShadow: "overlay",
        })}
        {...normalizeProps(dialog.content())}
      >
        <h2 {...normalizeProps(dialog.title())}>Delete account?</h2>
        <p {...normalizeProps(dialog.description())}>
          Escape, a click outside or 10 seconds closes this dialog. Tab stays
          inside.
        </p>
        <div className={css.class({ display: "flex", gap: "sm" })}>
          <button
            type="button"
            className={button}
            onClick={() => {
              setDeleted(true)
              dialog.setOpen(false)
            }}
          >
            Delete
          </button>
          <button className={button} {...normalizeProps(dialog.closeTrigger())}>
            Cancel
          </button>
        </div>
      </div>
    </>
  )
}

const tab = css.class({
  background: "transparent",
  color: "muted",
  borderWidth: "none",
  borderBottomWidth: "thick",
  borderBottomStyle: "solid",
  borderBottomColor: "transparent",
  paddingBlock: "sm",
  paddingInline: "lg",
  cursor: "pointer",
  "&[data-state=active]": {
    color: "text",
    fontWeight: "strong",
    borderBottomColor: "accent",
  },
})

export const App = () => {
  const tabs = Tabs.connect(
    useMachine(Tabs.machine, Tabs.setup({ values: sections })),
  )
  return (
    <main
      className={css.class({
        maxWidth: "prose",
        marginInline: "auto",
        paddingInline: "lg",
        paddingBlock: "xl",
      })}
    >
      <h1>sigil kit, drawn by React</h1>
      <Counter />
      <section {...normalizeProps(tabs.root())}>
        <div
          className={css.class({
            display: "flex",
            gap: "xs",
            borderBottomWidth: "hairline",
            borderBottomStyle: "solid",
            borderBottomColor: "line",
            marginBlock: "lg",
          })}
          {...normalizeProps(tabs.list())}
        >
          <button
            className={tab}
            {...normalizeProps(tabs.trigger("profile")())}
          >
            Profile
          </button>
          <button className={tab} {...normalizeProps(tabs.trigger("danger")())}>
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
