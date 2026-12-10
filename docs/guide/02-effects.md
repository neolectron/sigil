# Effects

The signal graph is synchronous. Everything async is an Effect, started under an owner and interrupted with
it. The Effect services come from the app's Layer, given once to `render`.

```ts snippets/effects.test.ts
const Greeting = component((props: { readonly name: Accessor<string> }) => {
  const greeting = resource(props.name, (name) =>
    Greeter.use((greeter) => greeter.greet(name)),
  )
  const save = action((name: string) =>
    Greeter.use((greeter) => greeter.greet(`${name}!`)),
  )
  fork(Effect.logInfo("Greeting mounted"))
```

|                       | Use it for                                      | When it stops                                                               |
| --------------------- | ----------------------------------------------- | --------------------------------------------------------------------------- |
| `resource(key, load)` | data that depends on signals                    | a new key interrupts the old load; the old value stays with `waiting: true` |
| `action(fn)`          | something the user triggers                     | a new `run` interrupts the previous one; `pending()` while running          |
| `fork(effect)`        | anything else: logging, polling, a subscription | the owner reruns or is disposed                                             |
| `useService(Tag)`     | calling a service from a handler                | —                                                                           |

Values are `AsyncResult`s from `effect/reactivity`:

```ts snippets/effects.test.ts
  return h.div(
    h.p(() => AsyncResult.getOrElse(greeting(), () => "loading…")),
```

Rendering is an Effect too. `render` provides its services to every fork, resource and action below, and
disposes the view when the Scope closes:

```ts snippets/effects.test.ts
yield * render(Greeting({ name }), container)
```
