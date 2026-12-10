import { useParams } from "@solidjs/router"
import { createMemo, createSignal, Loading } from "solid-js"
import { getNote } from "./notes.ts"

export const NotePage = () => {
  const params = useParams<{ id: string }>()
  const note = createMemo(() => getNote(Number(params.id)))
  const [count, setCount] = createSignal(0)
  let dialog: HTMLDialogElement | undefined
  return (
    <Loading fallback={<p>Loading…</p>}>
      <section>
        <h1 id="title">{note().title}</h1>
        <button id="inc" onClick={() => setCount((n) => n + 1)}>
          clicked {count()}
        </button>
        <p id="marker">version 1</p>
        <button onClick={() => dialog?.showModal()}>Open</button>
        <dialog ref={(el) => (dialog = el)}>
          <h2>{note().title}</h2>
          <button onClick={() => dialog?.close()}>Close</button>
        </dialog>
      </section>
    </Loading>
  )
}
