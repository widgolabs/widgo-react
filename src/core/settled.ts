import type { Message } from "./types";

/**
 * The replies that finished or failed between two states of the list. It runs on every streamed
 * delta, so unchanged messages are skipped by identity and the lookup is built only when needed.
 */
export function newlySettled(before: readonly Message[], after: readonly Message[]): Message[] {
  let known: Map<string, Message["status"]> | undefined;
  return after.filter((m, i) => {
    if (m === before[i] || m.role !== "assistant") return false;
    if (m.status !== "done" && m.status !== "error") return false;
    known ??= new Map(before.map((b) => [b.id, b.status]));
    return known.get(m.id) !== m.status;
  });
}
