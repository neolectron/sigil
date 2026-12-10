/** @jsxImportSource @solidjs/web */
import { render } from "@solidjs/web"
import { createMemo, createSignal, createStore, For } from "solid-js"

interface Todo {
  readonly id: number
  readonly text: string
  done: boolean
}

let nextId = 1
const [draft, setDraft] = createSignal("")
const [todos, setTodos] = createStore<Array<Todo>>([])
const left = createMemo(() => todos.filter((todo) => !todo.done).length)

render(
  () => (
    <section>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const text = draft().trim()
          if (text === "") return
          setTodos((all) => {
            all.push({ id: nextId++, text, done: false })
          })
          setDraft("")
        }}
      >
        <input
          value={draft()}
          placeholder="What needs doing?"
          onInput={(event) => setDraft(event.currentTarget.value)}
        />
        <button type="submit">Add</button>
      </form>
      <ul>
        <For each={todos}>
          {(todo) => (
            <li class={{ done: todo.done }}>
              <input
                type="checkbox"
                checked={todo.done}
                onChange={() =>
                  setTodos((all) => {
                    const target = all.find((t) => t.id === todo.id)
                    if (target !== undefined) target.done = !target.done
                  })
                }
              />
              {todo.text}
              <button
                onClick={() =>
                  setTodos((all) => all.filter((t) => t.id !== todo.id))
                }
              >
                ×
              </button>
            </li>
          )}
        </For>
      </ul>
      <p>{left()} left</p>
    </section>
  ),
  document.getElementById("app")!,
)
