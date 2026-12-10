import { component, For, h, Show } from "sigil/dom"
import { Link, useMatch } from "sigil/router"
import { computed, readContext, signal } from "sigil/signal"
import { ServicesKey } from "sigil/signal"
import { Context } from "effect"
import { type Filter, todosRoute } from "./routes.ts"
import { type Todo, Todos } from "./Todos.ts"

/**
 * TodoMVC with the builder: no JSX, no compiler. Lists only take `li` (the
 * builder checks it), every binding updates one node, and the filter is a
 * typed search param.
 */

const useTodos = () =>
  Context.get(readContext(ServicesKey) as Context.Context<Todos>, Todos)

const visible = (filter: Filter, todo: Todo) =>
  filter === "all" || (filter === "done" ? todo.done : !todo.done)

const TodoItem = component((props: { readonly todo: Todo }) => {
  const todos = useTodos()
  const editing = signal(false)
  const { todo } = props
  return h.li(
    {
      class: () =>
        [todo.done ? "done" : "", editing() ? "editing" : ""].join(" "),
    },
    Show({
      when: editing,
      fallback: h.div(
        { class: "view" },
        h.input({
          type: "checkbox",
          checked: todo.done,
          onChange: () => todos.toggle(todo.id),
        }),
        h.label({ onDblclick: () => editing.set(true) }, todo.title),
        h.button(
          {
            class: "destroy",
            "aria-label": `Delete ${todo.title}`,
            onClick: () => todos.remove(todo.id),
          },
          "×",
        ),
      ),
      children: h.input({
        class: "edit",
        value: todo.title,
        ref: (input) => queueMicrotask(() => input.focus()),
        onKeydown: (event) => {
          if (event.key === "Escape") editing.set(false)
          if (event.key === "Enter") event.currentTarget.blur()
        },
        onBlur: (event) => {
          if (!editing.peek()) return
          editing.set(false)
          todos.rename(todo.id, event.currentTarget.value)
        },
      }),
    }),
  )
})

const FilterLink = (filter: Filter, label: string) =>
  h.li(Link({ to: todosRoute, search: { filter }, children: label }))

export const TodoPage = component(() => {
  const todos = useTodos()
  const match = useMatch(todosRoute)
  const filter = () => match.search().filter
  const shown = computed(() =>
    todos.items().filter((todo) => visible(filter(), todo)),
  )
  const left = computed(() => todos.items().filter((todo) => !todo.done).length)
  return h.section(
    { class: "todoapp" },
    h.header(
      h.h1("todos"),
      h.input({
        class: "new-todo",
        placeholder: "What needs to be done?",
        autofocus: true,
        onKeydown: (event) => {
          if (event.key !== "Enter") return
          todos.add(event.currentTarget.value)
          event.currentTarget.value = ""
        },
      }),
    ),
    Show({
      when: () => todos.items().length > 0,
      children: [
        h.section(
          { class: "main" },
          h.input({
            class: "toggle-all",
            type: "checkbox",
            "aria-label": "Mark all as complete",
            checked: () => left() === 0,
            onChange: (event) => todos.toggleAll(event.currentTarget.checked),
          }),
          h.ul(
            { class: "todo-list" },
            For({
              each: shown,
              key: (todo) => todo,
              children: (todo) => TodoItem({ todo }),
            }),
          ),
        ),
        h.footer(
          { class: "footer" },
          h.span({ class: "todo-count" }, h.strong(left), () =>
            left() === 1 ? " item left" : " items left",
          ),
          h.ul(
            { class: "filters" },
            FilterLink("all", "All"),
            FilterLink("active", "Active"),
            FilterLink("done", "Done"),
          ),
          Show({
            when: () => todos.items().some((todo) => todo.done),
            children: h.button(
              { class: "clear-completed", onClick: () => todos.clearDone() },
              "Clear completed",
            ),
          }),
        ),
      ],
    }),
  )
})
