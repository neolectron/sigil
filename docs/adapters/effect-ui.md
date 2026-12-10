# sigil inside effect/ui

`@sigil/effect-ui` ([packages/effect-ui/src](../../packages/effect-ui/src)) runs sigil's renderer-agnostic
pieces inside an `effect/ui` (effect@4.2.0) app. This is the other direction from `sigil/dom`. The demo is
[examples/effect-ui-kit](../../examples/effect-ui-kit): kit `Tabs` and `Dialog` machines with effect/ui
markup, plus a sigil island. [Tests](../../packages/effect-ui/test/effect-ui.test.ts): tabs by click and
keys (`HtmlPlay` on `TestHost`); dialog effects and stop on unmount, and the island's render, new args,
values sent back and dispose (`BrowserHost` on happy-dom).

## 1. Machine binding: `MachineBinding.make(machine, { name, event })`

effect/ui has four extension points: Commands, Subscriptions, mounts and per-instance Layers. The binding
uses three of them:

| Need                                                | effect/ui mechanism                                                                                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a running machine, per instance, stopped on unmount | `Component.provide((props) => binding.layer(input, props.id))`. A props-function provide builds per instance in the instance Scope; `Layer.effect(Running, Machine.start(...))` stops the machine when that Scope closes |
| state into the Model                                | `subscriptions: () => [binding.changes((s) => Msg.Changed({ state: s }))]`, a `Stream.callback` over `actor.subscribe`                                                                                                   |
| events into the machine                             | a silent `Command.Service` (`binding.send(events)`) whose Layer captures the per-instance actor                                                                                                                          |

```ts
const TabsMachine = MachineBinding.make(Tabs.machine, { name: "Tabs", event })

// in Html.component(...).make({ ... }):
init: () => ({ tabs: TabsMachine.initial({ values }) }), // pure
update: {
  ChangedTabs: ($, { state }) => $.evolve({ tabs: state }),
  SentTabs: ($, { events }) => $.run(TabsMachine.send(events)),
},
subscriptions: () => [TabsMachine.changes((s) => Msg.ChangedTabs({ state: s }))],
view: (h, model) => {
  const { handle, spread } = TabsMachine.view({ state: model.tabs, input,
    id: h.props.id, sent: (events) => Msg.SentTabs({ events }) })
  const tabs = Tabs.connect(handle) // kit's own connect, unchanged
  return spread(h.div, tabs.list()).children(values.map((v) =>
    spread(h.button.key(v), tabs.trigger(v)()).children(v)))
},
// and on the component:
Component.provide((props: { readonly id: string }) =>
  TabsMachine.layer({ values }, props.id))
```

A click: the host sends `SentTabs([Select])`; `update` runs `Send` (synchronously, in the listener);
`actor.send` transitions; the subscription offers `ChangedTabs`; the next flush renders `aria-selected`.

The Dialog's `effects` (Escape and outside-pointer listeners, focus trap) and its `entry`/`exit` (focus in,
focus back, `onOpenChange`) run as written, in the machine's state Scope inside the instance Layer. effect/ui
never sees them: an Escape on `document` changes machine state, and the Model follows. The test checks this:
Escape closes the dialog, focus returns to the trigger, and unmounting while open runs `exit`.

### `spread`: reusing kit's callback prop bags

kit's `connect` needs a `Handle`. Inside a view there is no live actor, only the Model. So `view()` builds a
Handle from the mirrored state whose `send` only records. `spread(builder, bag)` then applies the bag:

- A `string`, `number` or `true` value becomes `.attr(key, …)`. `false` and `undefined` remove the attribute.
- An `onX` callback becomes `.on("x", payload => …, { preventDefault: true })`. The handler replays kit's
  callback with the plain payload plus a no-op `preventDefault`. If the callback recorded events, it returns
  `Sent({ events })`. Otherwise it returns `undefined`, so the host leaves the event alone.

kit's arrow-key table, ids, ARIA and `data-state` are reused as they are; nothing is rewritten per component.

## 2. Island binding: `Island.make(name, argsFields, render)`

`render(args, emit)` builds a sigil view. `Island.make` wraps it in `Mount.makeStream`:

```ts
const Tally = Island.make(
  "Tally",
  { step: Schema.Number },
  (args, emit: (n: number) => void) =>
    sigil.button({ onClick: () => emit(args().step) }, () => `+${args().step}`),
)
// effect/ui view:
h.div.onMount(Tally({ step }).pipe(Mount.map((n) => Msg.Added({ n }))))
```

- **Body**: `renderUnsafe(component(() => render(current, emit))({}), node, services)`. The view is built
  under a fresh sigil owner, with the component's Effect services, so `fork`/`resource` inside the island
  can use them. It must run inside `component`: building it before `renderUnsafe` leaves `onCleanup` without
  an owner. The first test caught this.
- **Props in**: the mount's `changes` Stream goes to `signal.set`. effect/ui compares args with the Schema
  equivalence, so only a real change reaches sigil, and only the regions that read `args()` update. The
  `<button>` node stays the same (tested).
- **Events out**: `emit` goes to `Queue.offerUnsafe`, then the Stream, `Mount.map`, a message.
- **Dispose**: the mount Scope closes when the element leaves the view. A finalizer disposes the owner and
  removes the nodes (tested with `onCleanup`).

## 3. Mismatches between statechart + callbacks and TEA messages

1. **Events are data in effect/ui and callbacks in kit.** effect/ui handlers return a message from a plain
   payload (`{ key, shift, … }`), never a DOM event. kit bags hold closures that call `send` and
   `event.preventDefault()`. `spread` bridges the two by replaying the callback against a recording `send`.
   This works because kit follows a convention: it prevents the default exactly when it sends. That matches
   effect/ui's "a returned message prevents". A kit handler that reads `event.target`, or prevents without
   sending, would break.
2. **Schemas everywhere.** Messages, Command args and the Model must be Schemas. Machines are plain TS
   unions, so `TabsEvent`/`DialogEvent`/states are declared again
   ([examples/effect-ui-kit/src/kit.ts](../../examples/effect-ui-kit/src/kit.ts)) and nothing checks they
   match the machine types beyond assignability.
3. **Callbacks in input** (`onValueChange`, `onOpenChange`) cannot be props: props are Schemas and the
   Layer is built once. Use `$.emit` on `Changed` instead. Controlled props (`value`, `open`) are not wired:
   `reconcile`/`setProps` would need a keyed provide or a Command.
4. **Two sources of state.** The live state is in the machine and the Model has a copy that lags by one
   Subscription hop. `update` must not branch on `model.state` to predict a transition. Send the event and
   let the machine decide.
5. **Timing.** sigil commits state and DOM in the same `send`. In effect/ui the DOM changes one flush later.
   Dialog's `entry` focuses the content after `Effect.yieldNow`. It works on happy-dom (asserted), but a real
   browser refuses to focus `hidden` content if the flush has not happened yet. That is **not verified in a
   browser** here: no Chrome was reachable.
6. **Ids are a contract.** Machine effects find elements with `elements.get(part)`, which reads
   `getElementById(id + ":" + part)`. The binding repeats sigil's private id format so view and machine
   agree. Machine effects also assume the real DOM: on `TestHost` (Play) those lookups find nothing. Tabs
   still pass there; the Dialog test needs `BrowserHost`.
7. **The Handle mixes render data and a live store** (`handle.actor.props()`, `.elements`, `.subscribe`).
   A view-time Handle has to stub `setProps`/`subscribe`.

## 4. effect/ui versus sigil for this

- **Better in effect/ui**: lifetimes come from the framework (per-instance Layers, keyed Subscriptions,
  mount Scopes), so the machine's stop is one `Layer.effect`. `HtmlPlay` drives the real Command, Layer and
  Subscription with role locators, and the message log shows `SentTabs`/`ChangedTabs` as data. Island
  args are compared by Schema before they reach sigil.
- **Worse in effect/ui**: every interaction takes two messages and two passes (`Sent`, then `Changed`),
  and the whole component view is re-run and diffed where sigil patches one attribute. The schema
  duplication, the event bridge and the one-flush lag come from TEA, not from the binding. Mount bodies
  don't run on `TestHost`, so islands are tested on `BrowserHost` + happy-dom with real sleeps.

## 5. Core changes that would help (not made: outside this package)

- `sigil/machine`: export the scope id format (`Machine.scope(machineId, id)`). The binding copies
  `${id}:${part}` today.
- kit `connect`: take `{ state, props, scope, send }` instead of a full `Handle` with `service`, so a pure
  view can call it without a stub actor.
- kit `connect`: optionally emit **event descriptors** (`onClick: { _tag: "Toggle" }` and a key table
  `onKeyDown: { ArrowRight: Move(next) }`) next to the callbacks. Message-based renderers (effect/ui,
  terminals, native) could then map them without replaying closures.
- Ship Schemas for kit events and states (`Tabs.Event`, `Dialog.State`). That removes mismatch 2 and gives
  devtools typed payloads.

## 6. Lessons

- The **per-instance Layer** is effect/ui's home for an external store. A Command lives for one event,
  Commands cannot reach a Subscription's resources, and `UiAtom` would need a registry and an
  instance-keyed family.
- A Subscription that offers the current value first avoids a separate "load initial state" step.
  `initial()` stays pure, which keeps SSR possible.
- One `connect` can serve React, sigil and effect/ui only if prop bags stay plain data, or callbacks keep
  the rule "send iff prevent".
