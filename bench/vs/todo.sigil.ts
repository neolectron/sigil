import { For, h, renderUnsafe } from "sigil/dom"
import { computed, type Signal, signal } from "sigil/signal"

interface Todo {
  readonly id: number
  readonly text: string
  readonly done: Signal<boolean>
}

let nextId = 1
const draft = signal("")
const todos = signal<ReadonlyArray<Todo>>([])
const left = computed(() => todos().filter((todo) => !todo.done()).length)

renderUnsafe(
  h.section(
    h.form(
      {
        onSubmit: (event) => {
          event.preventDefault()
          const text = draft.peek().trim()
          if (text === "") return
          todos.update((all) => [
            ...all,
            { id: nextId++, text, done: signal(false) },
          ])
          draft.set("")
        },
      },
      h.input({
        value: draft,
        placeholder: "What needs doing?",
        onInput: (event) => draft.set(event.currentTarget.value),
      }),
      h.button({ type: "submit" }, "Add"),
    ),
    h.ul(
      For({
        each: todos,
        key: (todo) => todo.id,
        children: (todo) =>
          h.li(
            { class: () => (todo.done() ? "done" : undefined) },
            h.input({
              type: "checkbox",
              checked: todo.done,
              onChange: () => todo.done.update((done) => !done),
            }),
            todo.text,
            h.button(
              {
                onClick: () =>
                  todos.update((all) => all.filter((t) => t !== todo)),
              },
              "×",
            ),
          ),
      }),
    ),
    h.p(left, " left"),
  ),
  document.getElementById("app")!,
)
