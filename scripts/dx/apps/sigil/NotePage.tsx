import { Dialog } from "@sigil/kit"
import { Effect } from "effect"
import type { Route } from "sigil/router"
import { useMachine } from "sigil/machine"
import { signal } from "sigil/signal"
import type { noteRoute } from "./routes.tsx"

export const NotePage = (note: Route.MatchHandle<typeof noteRoute>) =>
  Effect.gen(function* () {
    const count = signal(0)
    const setup = Dialog.setup({ modal: true })
    const dialog = Dialog.connect(
      yield* useMachine(Dialog.machine, setup),
      setup,
    )
    return (
      <section>
        <h1 id="title">{() => note.data().title}</h1>
        <button id="inc" onClick={() => count.update((n) => n + 1)}>
          clicked {count}
        </button>
        <p id="marker">version 1</p>
        <button bind={dialog.trigger}>Open</button>
        <div bind={dialog.content}>
          <h2 bind={dialog.title}>{() => note.data().title}</h2>
          <button bind={dialog.closeTrigger}>Close</button>
        </div>
      </section>
    )
  })
