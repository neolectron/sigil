import { Effect, Random, Schedule, Stream } from "effect"
import { box, text } from "@sigil/design/terminal"
import { Tabs } from "@sigil/kit"
import { type Key, t } from "@sigil/terminal"
import { useMachine } from "sigil/machine"
import { component, For } from "sigil/render"
import { fromStream, type Signal, signal } from "sigil/signal"

export const panels = ["Overview", "CPU", "Todos"] as const

const tabKeys: Record<string, Tabs.TabsEvent> = {
  ArrowRight: Tabs.TabsEvent.Move({ by: "next" }),
  ArrowLeft: Tabs.TabsEvent.Move({ by: "previous" }),
  Home: Tabs.TabsEvent.Move({ by: "first" }),
  End: Tabs.TabsEvent.Move({ by: "last" }),
}

const bars = "▁▂▃▄▅▆▇█"
const wave = Array.from({ length: 40 }, (_, i) =>
  Math.round(50 + 40 * Math.sin(i / 3)),
)

/** The same design vocabulary and tokens as the web examples, lowered to cells and ANSI colors. */
const frame = box({
  $frame: { border: "$cyan-400", corners: "md", padX: "sm" },
})
const panel = box({ $frame: { corners: "none", padX: "sm" } })
const row = box({ $layout: { flow: "stackX", gap: "sm" } })
const ok = text({ $text: { color: "$green-400" } })
const warm = text({ $text: { color: "$amber-400" } })
const strong = text({ $text: { weight: "strong" } })

interface Todo {
  readonly id: number
  readonly title: string
  readonly done: Signal<boolean>
}

/**
 * The same `Tabs.machine` and `Tabs.connect` the DOM kit uses: `api.content`
 * is bound to each panel box, so its `hidden` decides what is painted.
 */
export const App = component((props: { readonly keys: Stream.Stream<Key> }) =>
  Effect.gen(function* () {
    const tabs = yield* useMachine(Tabs.machine, Tabs.setup({ values: panels }))
    const api = Tabs.connect(tabs)
    const uptime = yield* fromStream(
      Stream.fromSchedule(Schedule.spaced("1 second")),
      0,
    )
    const cpu = yield* fromStream(
      Stream.fromSchedule(Schedule.spaced("250 millis")).pipe(
        Stream.mapEffect(() => Random.nextIntBetween(0, 100)),
        Stream.scan(
          () => wave,
          (history, load) => [...history.slice(1), load],
        ),
      ),
      wave,
    )
    let nextId = 4
    const todos = signal<ReadonlyArray<Todo>>(
      ["Port the renderer", "Paint with ANSI", "Ship the demo"].map(
        (title, i) => ({
          id: i + 1,
          title,
          done: signal(i === 0),
        }),
      ),
    )
    const selected = signal(1)
    const moveSelection = (by: number) => {
      const list = todos()
      const index = list.findIndex((todo) => todo.id === selected())
      const next = list[Math.min(list.length - 1, Math.max(0, index + by))]
      if (next !== undefined) selected.set(next.id)
    }
    yield* Effect.forkScoped(
      Stream.runForEach(props.keys, (key) =>
        Effect.sync(() => {
          const move = tabKeys[key.key]
          if (move !== undefined) return tabs.send(move)
          if (api.value() !== "Todos") return
          if (key.key === "ArrowUp") moveSelection(-1)
          else if (key.key === "ArrowDown") moveSelection(1)
          else if (key.key === " ")
            todos()
              .find((todo) => todo.id === selected())
              ?.done.update((d) => !d)
          else if (key.key === "a") {
            const id = nextId++
            todos.update((list) => [
              ...list,
              { id, title: `Todo #${id}`, done: signal(false) },
            ])
            selected.set(id)
          } else if (key.key === "d") {
            moveSelection(1)
            todos.update((list) =>
              list.filter(
                (todo) => todo.id !== selected() || list.length === 1,
              ),
            )
          }
        }),
      ),
    )
    return t.box(
      { ...frame, title: "sigil · terminal" },
      t.box(
        row,
        ...panels.map((panel) =>
          t.text(
            {
              inverse: () => api.value() === panel,
              bold: () => api.value() === panel,
            },
            ` ${panel} `,
          ),
        ),
        t.spacer(),
        t.text({ dim: true }, "←/→ tabs  q quit"),
      ),
      t.box(
        { ...panel, bind: api.content("Overview"), title: "Overview" },
        t.text("Views are host-independent: this is the in-memory tree host,"),
        t.text("painted to ANSI lines. The tabs are @sigil/kit's machine."),
        t.text(ok, () => `uptime ${uptime()}s`),
      ),
      t.box(
        { ...panel, bind: api.content("CPU"), title: "CPU" },
        t.box(
          row,
          t.text(warm, () =>
            cpu()
              .map((v) => bars[Math.min(7, Math.floor(v / 12.5))])
              .join(""),
          ),
          t.text(strong, () => `${String(cpu().at(-1) ?? 0).padStart(3)}%`),
        ),
      ),
      t.box(
        { ...panel, bind: api.content("Todos"), title: "Todos" },
        For({
          each: todos,
          key: (todo) => todo.id,
          children: (todo) =>
            t.text(
              { inverse: () => selected() === todo.id, dim: todo.done },
              () => (todo.done() ? "[x] " : "[ ] "),
              todo.title,
            ),
        }),
        t.text({ dim: true }, "↑/↓ select  space toggle  a add  d delete"),
      ),
    )
  }),
)
