import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"

const Todo = Schema.Struct({
  id: Schema.Number,
  text: Schema.String,
  done: Schema.Boolean,
})

const TodosMessage = UiSchema.TaggedEnum({
  UpdatedDraft: { draft: Schema.String },
  SubmittedForm: {},
  ToggledTodo: { id: Schema.Number },
  ClickedRemove: { id: Schema.Number },
})

const Todos = Html.component({
  name: "Todos",
  model: Schema.Struct({
    draft: Schema.String,
    nextId: Schema.Number,
    todos: Schema.Array(Todo),
  }),
  message: TodosMessage,
}).make({
  init: () => ({ draft: "", nextId: 1, todos: [] }),
  update: {
    UpdatedDraft: ($, { draft }) => $.evolve({ draft }),
    SubmittedForm: ($) => {
      const text = $.model.draft.trim()
      if (text === "") return $.model
      return $.evolve({
        draft: "",
        nextId: (id) => id + 1,
        todos: (todos) => [...todos, { id: $.model.nextId, text, done: false }],
      })
    },
    ToggledTodo: ($, { id }) =>
      $.evolve({
        todos: (todos) =>
          todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
      }),
    ClickedRemove: ($, { id }) =>
      $.evolve({ todos: (todos) => todos.filter((t) => t.id !== id) }),
  },
  view: (h, model) =>
    h.section(
      h.form.on("submit", TodosMessage.SubmittedForm()).children(
        h.input
          .attr("placeholder", "What needs doing?")
          .value(model.draft)
          .on("input", ({ value }) =>
            TodosMessage.UpdatedDraft({ draft: value }),
          ),
        h.button.attr("type", "submit").children("Add"),
      ),
      h.ul(
        model.todos.map((todo) =>
          h.li
            .key(String(todo.id))
            .class(todo.done && "done")
            .children(
              h.input
                .attr("type", "checkbox")
                .checked(todo.done)
                .on("change", TodosMessage.ToggledTodo({ id: todo.id })),
              todo.text,
              h.button
                .on("click", TodosMessage.ClickedRemove({ id: todo.id }))
                .children("×"),
            ),
        ),
      ),
      h.p(`${model.todos.filter((t) => !t.done).length} left`),
    ),
})

BrowserHost.mount(Todos, {}, document.getElementById("app")!).pipe(
  Layer.launch,
  Effect.runFork,
)
