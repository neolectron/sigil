import { type Child, component, element, type Props } from "sigil/render"

/**
 * The optional JSX adapter: `jsxImportSource: "@sigil/jsx"`. It produces the
 * same Views as `h`, so JSX and builder code mix freely. JSX cannot type
 * children (every expression is `JSX.Element`), so use `h` where the content
 * model matters.
 */

type Accessible<A> = A | (() => A)

type EventHandlers = {
  readonly [K in keyof GlobalEventHandlersEventMap as `on${Capitalize<K>}`]?: (
    event: GlobalEventHandlersEventMap[K],
  ) => void
}

/** Attributes accept a value or an accessor; an accessor binds the attribute fine-grained. */
export interface HTMLAttributes extends EventHandlers {
  readonly children?: Child
  readonly class?: Accessible<string | undefined>
  readonly id?: Accessible<string | undefined>
  readonly style?: Accessible<Record<string, string | number | undefined>>
  /** A reactive prop bag, such as a machine part from `connect`. */
  readonly bind?: () => Props
  readonly ref?: (element: HTMLElement) => void
  readonly [attribute: string]: unknown
}

export const Fragment = (props: { readonly children?: Child }): Child =>
  props.children

export const jsx = (
  type: string | ((props: never) => Child),
  props: Props,
): Child =>
  typeof type === "string"
    ? element(type, props)
    : type === Fragment
      ? (props["children"] as Child)
      : component(type as (props: Props) => Child)(props)

export const jsxs = jsx
export const jsxDEV = jsx

export declare namespace JSX {
  type Element = Child
  interface ElementChildrenAttribute {
    children: {}
  }
  type IntrinsicElements = {
    readonly [K in keyof HTMLElementTagNameMap]: HTMLAttributes
  } & {
    readonly [K in keyof SVGElementTagNameMap]: HTMLAttributes
  }
}
