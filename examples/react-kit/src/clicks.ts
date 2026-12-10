import { computed, signal } from "sigil/signal"

/** Plain sigil state: React reads it with useSignal, main.tsx watches it outside React. */
export const clicks = signal(0)
export const parity = computed(() => (clicks() % 2 === 0 ? "even" : "odd"))
