import { Context } from "effect"
import type { ActorRef } from "effect-machine"

/**
 * The renderer side of state machines. Machines themselves are
 * `effect-machine` machines: Schema states and events, transitions, and
 * work owned by a state (`.spawn`, `.task`, `.timeout`) that is interrupted
 * when the state is left. sigil adds what a UI needs around a running actor:
 * stable element ids, an anatomy, and a renderer-neutral handle.
 */

export interface Tagged {
  readonly _tag: string
}

/**
 * Stable DOM ids and element lookup for one actor's parts. Machine work that
 * touches the DOM (focus, dismissal) reads it as a service, so the machine
 * stays independent of the renderer that provides it.
 */
export class Elements extends Context.Service<
  Elements,
  {
    readonly id: (part: string) => string
    readonly get: (part: string) => HTMLElement | null
  }
>()("sigil/machine/Elements") {}

let instances = 0

/** Elements for a new actor; `base` defaults to `<name>-<n>`. */
export const makeElements = (
  name: string,
  base: string = `${name}-${++instances}`,
): Elements["Service"] => {
  const id = (part: string) => `${base}:${part}`
  return Elements.of({
    id,
    get: (part) =>
      typeof document === "undefined"
        ? null
        : document.getElementById(id(part)),
  })
}

/**
 * What `connect` functions read: the renderer-neutral face of a running
 * actor. Each renderer makes `state()` reactive its own way (a signal in
 * sigil, a `useSyncExternalStore` snapshot in React, the Model in effect/ui),
 * so one `connect` serves every renderer.
 */
export interface Handle<S extends Tagged, E extends Tagged> {
  readonly state: () => S
  readonly send: (event: E) => void
  readonly matches: (...tags: ReadonlyArray<S["_tag"]>) => boolean
  readonly actor: ActorRef<S, E>
  readonly elements: Elements["Service"]
}

/** Anatomy: the named parts of a component, stamped with data-component/data-part. */
export const anatomy = <const Parts extends ReadonlyArray<string>>(
  name: string,
  parts: Parts,
) =>
  Object.fromEntries(
    parts.map((part) => [part, { "data-component": name, "data-part": part }]),
  ) as {
    readonly [K in Parts[number]]: {
      readonly "data-component": string
      readonly "data-part": K
    }
  }
