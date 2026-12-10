import { getRouteApi } from "@tanstack/react-router"
import { useRef, useState } from "react"

const route = getRouteApi("/notes/$id")

export const NotePage = () => {
  const note = route.useLoaderData()
  const [count, setCount] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <section>
      <h1 id="title">{note.title}</h1>
      <button id="inc" onClick={() => setCount((n) => n + 1)}>
        clicked {count}
      </button>
      <p id="marker">version 1</p>
      <button onClick={() => dialog.current?.showModal()}>Open</button>
      <dialog ref={dialog}>
        <h2>{note.title}</h2>
        <button onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </section>
  )
}
