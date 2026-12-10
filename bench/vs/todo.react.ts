import { createElement as e, useState } from "react"
import { createRoot } from "react-dom/client"

interface Todo {
  readonly id: number
  readonly text: string
  readonly done: boolean
}

let nextId = 1

const Todos = () => {
  const [draft, setDraft] = useState("")
  const [todos, setTodos] = useState<ReadonlyArray<Todo>>([])
  return e(
    "section",
    null,
    e(
      "form",
      {
        onSubmit: (event: { preventDefault: () => void }) => {
          event.preventDefault()
          const text = draft.trim()
          if (text === "") return
          setTodos((all) => [...all, { id: nextId++, text, done: false }])
          setDraft("")
        },
      },
      e("input", {
        value: draft,
        placeholder: "What needs doing?",
        onChange: (event: { currentTarget: HTMLInputElement }) =>
          setDraft(event.currentTarget.value),
      }),
      e("button", { type: "submit" }, "Add"),
    ),
    e(
      "ul",
      null,
      todos.map((todo) =>
        e(
          "li",
          { key: todo.id, className: todo.done ? "done" : undefined },
          e("input", {
            type: "checkbox",
            checked: todo.done,
            onChange: () =>
              setTodos((all) =>
                all.map((t) =>
                  t.id === todo.id ? { ...t, done: !t.done } : t,
                ),
              ),
          }),
          todo.text,
          e(
            "button",
            {
              onClick: () =>
                setTodos((all) => all.filter((t) => t.id !== todo.id)),
            },
            "×",
          ),
        ),
      ),
    ),
    e("p", null, todos.filter((t) => !t.done).length, " left"),
  )
}

createRoot(document.getElementById("app")!).render(e(Todos))
