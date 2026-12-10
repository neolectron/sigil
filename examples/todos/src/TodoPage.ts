import { css } from "@sigil/design"
import { component, For, h, Show } from "sigil/dom"
import { Effect } from "effect"
import { Link, type Route } from "sigil/router"
import { computed, signal } from "sigil/signal"
import { type Filter, todosRoute } from "./routes.ts"
import { type Todo, Todos } from "./Todos.ts"

/**
 * TodoMVC with the builder: no JSX, no compiler. Lists only take `li` (the
 * builder checks it), every binding updates one node, and the filter is a
 * typed search param.
 */

const field = {
  width: "full",
  boxSizing: "border-box",
  paddingBlock: "md",
  paddingInline: "lg",
  fontSize: "lead",
  borderWidth: "none",
  borderBottomWidth: "hairline",
  borderBottomStyle: "solid",
  borderBottomColor: "line",
  backgroundColor: "panel",
  color: "text",
} as const

const plainButton = {
  borderWidth: "none",
  background: "transparent",
  color: "muted",
  cursor: "pointer",
} as const

const styles = {
  app: css.class({
    maxWidth: "narrow",
    marginInline: "auto",
    marginBlock: "2xl",
    backgroundColor: "panel",
    boxShadow: "raised",
  }),
  title: css.class({
    textAlign: "center",
    fontSize: "display",
    fontWeight: "thin",
    color: "brand",
    margin: 0,
    paddingTop: "lg",
  }),
  newTodo: `new-todo ${css.class(field, { paddingInline: "2xl" })}`,
  edit: `edit ${css.class(field)}`,
  main: css.class({ position: "relative" }),
  toggleAll: css.class({
    position: "absolute",
    left: "edge",
    $raw: { top: "-36px" },
  }),
  list: `todo-list ${css.class({ listStyle: "none", margin: 0, padding: 0 })}`,
  item: css.class({
    borderBottomWidth: "hairline",
    borderBottomStyle: "solid",
    borderBottomColor: "line",
  }),
  view: css.class({
    display: "flex",
    alignItems: "center",
    gap: "md",
    paddingBlock: "md",
    paddingInline: "lg",
  }),
  label: css.class({ flex: "fill" }),
  doneLabel: css.class({
    flex: "fill",
    textDecoration: "line-through",
    color: "muted",
  }),
  destroy: css.class(plainButton, {
    fontSize: "title",
    color: "brand",
    _hover: { color: "text" },
  }),
  footer: css.class({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBlock: "sm",
    paddingInline: "lg",
    fontSize: "small",
    color: "muted",
  }),
  filters: css.class({
    display: "flex",
    gap: "xs",
    listStyle: "none",
    margin: 0,
    padding: 0,
  }),
  filter: css.class({
    color: "muted",
    textDecoration: "none",
    paddingBlock: "xs",
    paddingInline: "sm",
    borderWidth: "hairline",
    borderStyle: "solid",
    borderColor: "transparent",
    borderRadius: "sm",
    _hover: { borderColor: "line" },
    "&[aria-current=page]": { borderColor: "brand", color: "text" },
  }),
  clear: css.class(plainButton, { _hover: { color: "text" } }),
}

const visible = (filter: Filter, todo: Todo) =>
  filter === "all" || (filter === "done" ? todo.done : !todo.done)

const TodoItem = component(
  (props: { readonly todos: Todos["Service"]; readonly todo: Todo }) => {
    const { todos } = props
    const editing = signal(false)
    const { todo } = props
    return h.li(
      { class: styles.item },
      Show({
        when: editing,
        fallback: h.div(
          { class: styles.view },
          h.input({
            type: "checkbox",
            checked: todo.done,
            onChange: () => todos.toggle(todo.id),
          }),
          h.label(
            {
              class: todo.done ? styles.doneLabel : styles.label,
              onDblclick: () => editing.set(true),
            },
            todo.title,
          ),
          h.button(
            {
              class: styles.destroy,
              "aria-label": `Delete ${todo.title}`,
              onClick: () => todos.remove(todo.id),
            },
            "×",
          ),
        ),
        children: h.input({
          class: styles.edit,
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
  },
)

const FilterLink = (filter: Filter, label: string) =>
  h.li(
    Link({
      to: todosRoute,
      search: { filter },
      class: styles.filter,
      children: label,
    }),
  )

export const TodoPage = Effect.fnUntraced(function* (
  match: Route.MatchHandle<typeof todosRoute>,
) {
  const todos = yield* Todos
  const filter = () => match.search().filter
  const shown = computed(() =>
    todos.items().filter((todo) => visible(filter(), todo)),
  )
  const left = computed(() => todos.items().filter((todo) => !todo.done).length)
  return h.section(
    { class: styles.app },
    h.header(
      h.h1({ class: styles.title }, "todos"),
      h.input({
        class: styles.newTodo,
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
          { class: styles.main },
          h.input({
            class: styles.toggleAll,
            type: "checkbox",
            "aria-label": "Mark all as complete",
            checked: () => left() === 0,
            onChange: (event) => todos.toggleAll(event.currentTarget.checked),
          }),
          h.ul(
            { class: styles.list },
            For({
              each: shown,
              key: (todo) => todo,
              children: (todo) => TodoItem({ todos, todo }),
            }),
          ),
        ),
        h.footer(
          { class: styles.footer },
          h.span({ class: "todo-count" }, h.strong(left), () =>
            left() === 1 ? " item left" : " items left",
          ),
          h.ul(
            { class: styles.filters },
            FilterLink("all", "All"),
            FilterLink("active", "Active"),
            FilterLink("done", "Done"),
          ),
          Show({
            when: () => todos.items().some((todo) => todo.done),
            children: h.button(
              { class: styles.clear, onClick: () => todos.clearDone() },
              "Clear completed",
            ),
          }),
        ),
      ],
    }),
  )
})
