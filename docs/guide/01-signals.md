# Signals

A **signal** holds a value. A **computed** derives one. A **watcher** (`watch`) reruns when what it read
changes. Every computation is an **owner**: disposing it disposes what it created.

```ts snippets/signals.test.ts
const count = signal(1)
const double = computed(() => count() * 2)
const dispose = owner((dispose) => {
  watch(() => log.push(`double is ${double()}`))
  return dispose
})

count.set(2)
batch(() => {
  count.set(3)
  count.update((n) => n + 1)
})
dispose()
count.set(100)

expect(log).toEqual(["double is 2", "double is 4", "double is 8"])
```

`batch` turns several writes into one rerun. After `dispose`, nothing reruns.

## Cleanup

`onCleanup` runs when the owner reruns or is disposed:

```ts snippets/signals.test.ts
const user = signal("ada")
owner(() => {
  watch(() => {
    const name = user()
    onCleanup(() => log.push(`stop watching ${name}`))
  })
})

user.set("grace")

expect(log).toEqual(["stop watching ada"])
```

## Reading without subscribing

`untrack(fn)` reads without subscribing the current computation; `signal.peek()` does it for one signal.

## Selection in long lists

`selector(source)` returns `isSelected(key)`. Moving the selection reruns two bindings, not one per row:

```ts snippets/signals.test.ts
const selected = signal(1)
const isSelected = selector(selected)
```

## Passing values down

Signals have no injection of their own. A value that everything below needs is an Effect service, given to a
subtree with `provideService` (see [Effects](02-effects.md#services-for-a-subtree)).
