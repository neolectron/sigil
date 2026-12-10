import { Effect, Random, Schedule, Stream } from "effect"
import { Tabs } from "@sigil/kit"
import { type Key, t } from "@sigil/terminal"
import { useMachine } from "sigil/machine"
import { component, For } from "sigil/render"
import { fork, fromStream, type Signal, signal } from "sigil/signal"

export const panels = ["Overview", "CPU", "Todos"] as const

const tabKeys: Record<string, Tabs.TabsEvent> = {
  ArrowRight: { _tag: "Move", by: "next" },
  ArrowLeft: { _tag: "Move", by: "previous" },
  Home: { _tag: "Move", by: "first" },
  End: { _tag: "Move", by: "last" },
}

const bars = "▁▂▃▄▅▆▇█"
const wave = Array.from({ length: 40 }, (_, i) =>
  Math.round(50 + 40 * Math.sin(i / 3)),
)

interface Todo {
  readonly id: number
  readonly title: string
  readonly done: Signal<boolean>
}

/**
 * The same `Tabs.machine` and `Tabs.connect` the DOM kit uses: `api.content`
 * is bound to each panel box, so its `hidden` decides what is painted.
 */
export const App = component((props: { readonly keys: Stream.Stream<Key> }) => {
  const tabs = useMachine(Tabs.machine, { values: panels })
  const api = Tabs.connect(tabs)
  const uptime = fromStream(Stream.fromSchedule(Schedule.spaced("1 second")), 0)
  const cpu = fromStream(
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
  fork(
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
            list.filter((todo) => todo.id !== selected() || list.length === 1),
          )
        }
      }),
    ),
  )
  return t.box(
    {
      border: "round",
      title: "sigil · terminal",
      paddingX: 1,
      borderColor: "cyan",
    },
    t.box(
      { direction: "row", gap: 1 },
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
      {
        bind: api.content("Overview"),
        border: "single",
        title: "Overview",
        paddingX: 1,
      },
      t.text("Views are host-independent: this is the in-memory tree host,"),
      t.text("painted to ANSI lines. The tabs are @sigil/kit's machine."),
      t.text({ color: "green" }, () => `uptime ${uptime()}s`),
    ),
    t.box(
      { bind: api.content("CPU"), border: "single", title: "CPU", paddingX: 1 },
      t.box(
        { direction: "row", gap: 1 },
        t.text({ color: "yellow" }, () =>
          cpu()
            .map((v) => bars[Math.min(7, Math.floor(v / 12.5))])
            .join(""),
        ),
        t.text(
          { bold: true },
          () => `${String(cpu().at(-1) ?? 0).padStart(3)}%`,
        ),
      ),
    ),
    t.box(
      {
        bind: api.content("Todos"),
        border: "single",
        title: "Todos",
        paddingX: 1,
      },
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
})
