import { Context, Effect, Layer, Schema } from "effect"
import { KeyValueStore } from "effect/persistence"
import { type Accessor, owner, signal, watch } from "sigil/signal"

export class Todo extends Schema.Class<Todo>("Todo")({
  id: Schema.Number,
  title: Schema.String,
  done: Schema.Boolean,
}) {}

/**
 * The todo list as a service: a signal the UI reads, plain synchronous
 * commands the UI calls, and persistence the Layer owns. Loading and saving
 * go through a Schema store, so a corrupt entry falls back to an empty list.
 */
export class Todos extends Context.Service<
  Todos,
  {
    readonly items: Accessor<ReadonlyArray<Todo>>
    readonly add: (title: string) => void
    readonly toggle: (id: number) => void
    readonly rename: (id: number, title: string) => void
    readonly remove: (id: number) => void
    readonly toggleAll: (done: boolean) => void
    readonly clearDone: () => void
  }
>()("sigil-todos/Todos") {
  static readonly layer = Layer.effect(
    Todos,
    Effect.gen(function* () {
      const store = KeyValueStore.toSchemaStore(
        yield* KeyValueStore.KeyValueStore,
        Schema.Array(Todo),
      )
      const saved = yield* store
        .get("todos")
        .pipe(Effect.orElseSucceed(() => undefined))
      const initial =
        saved !== undefined && saved._tag === "Some" ? saved.value : []
      const items = signal<ReadonlyArray<Todo>>(initial)
      let nextId = Math.max(0, ...initial.map((todo) => todo.id)) + 1

      const run = Effect.runForkWith(yield* Effect.context<never>())
      const dispose = owner((dispose) => {
        watch(() => {
          const todos = items()
          run(store.set("todos", todos).pipe(Effect.ignore))
        })
        return dispose
      })
      yield* Effect.addFinalizer(() => Effect.sync(dispose))

      const map = (f: (todo: Todo) => Todo) =>
        items.update((todos) => todos.map(f))
      return Todos.of({
        items,
        add: (title) => {
          const trimmed = title.trim()
          if (trimmed === "") return
          items.update((todos) => [
            ...todos,
            new Todo({ id: nextId++, title: trimmed, done: false }),
          ])
        },
        toggle: (id) =>
          map((todo) =>
            todo.id === id ? new Todo({ ...todo, done: !todo.done }) : todo,
          ),
        rename: (id, title) =>
          title.trim() === ""
            ? items.update((todos) => todos.filter((todo) => todo.id !== id))
            : map((todo) =>
                todo.id === id
                  ? new Todo({ ...todo, title: title.trim() })
                  : todo,
              ),
        remove: (id) =>
          items.update((todos) => todos.filter((todo) => todo.id !== id)),
        toggleAll: (done) => map((todo) => new Todo({ ...todo, done })),
        clearDone: () =>
          items.update((todos) => todos.filter((todo) => !todo.done)),
      })
    }),
  )
}
