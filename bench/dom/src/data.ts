/** The js-framework-benchmark data set: 1000 or 10000 rows of random labels. */
const adjectives = [
  "pretty",
  "large",
  "big",
  "small",
  "tall",
  "short",
  "long",
  "handsome",
  "plain",
  "quaint",
  "clean",
  "elegant",
  "easy",
  "angry",
  "crazy",
  "helpful",
  "mushy",
  "odd",
  "unsightly",
  "adorable",
  "important",
  "inexpensive",
  "cheap",
  "expensive",
  "fancy",
]
const colours = [
  "red",
  "yellow",
  "blue",
  "green",
  "pink",
  "brown",
  "purple",
  "brown",
  "white",
  "black",
  "orange",
]
const nouns = [
  "table",
  "chair",
  "house",
  "bbq",
  "desk",
  "car",
  "pony",
  "cookie",
  "sandwich",
  "burger",
  "pizza",
  "mouse",
  "keyboard",
]

let seed = 1
const random = (max: number) => {
  seed = (seed * 16807) % 2147483647
  return seed % max
}
let nextId = 1

export const labels = (
  count: number,
): Array<{ readonly id: number; readonly label: string }> =>
  Array.from({ length: count }, () => ({
    id: nextId++,
    label: `${adjectives[random(adjectives.length)]} ${colours[random(colours.length)]} ${nouns[random(nouns.length)]}`,
  }))

/**
 * What every implementation exposes to the driver. Each call returns after the
 * DOM is updated, or returns a promise that settles once it is (effect/ui
 * renders on a microtask).
 */
type Done = void | Promise<void>
export interface Bench {
  readonly run: () => Done
  readonly runLots: () => Done
  readonly add: () => Done
  readonly update: () => Done
  readonly clear: () => Done
  readonly swap: () => Done
  readonly select: (index: number) => Done
  readonly remove: (index: number) => Done
}
