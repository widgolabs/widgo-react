/** A text in pieces; every second one, from the second, is only on this side. */
export type Marked = readonly string[];

// Past these the marks would cost more than they tell: two pages of text differ all over.
const MAX_CHARS = 20_000;
const MAX_PAIRS = 40_000;

/** Words with the space after them, so joining gives the text back. */
const split = (text: string): string[] => text.match(/\S+\s*|\s+/g) ?? [];

/** The words only one of two texts has; null when they share none, or are too long to compare. */
export function markWords(a: string, b: string): [Marked, Marked] | null {
  if (a.length + b.length > MAX_CHARS) return null;
  const x = split(a);
  const y = split(b);
  const alike = (i: number, j: number) => x[i]?.trim() === y[j]?.trim();
  const keptX = new Set<number>();
  const keptY = new Set<number>();
  const keep = (i: number, j: number) => {
    keptX.add(i);
    keptY.add(j);
  };
  // Most edits touch a few words, so the ends that match are out of the way first.
  let start = 0;
  let endX = x.length;
  let endY = y.length;
  while (start < Math.min(endX, endY) && alike(start, start)) keep(start, start++);
  while (Math.min(endX, endY) > start && alike(endX - 1, endY - 1)) keep(--endX, --endY);

  if ((endX - start) * (endY - start) <= MAX_PAIRS) {
    // The longest common subsequence of what is left: `len(i, j)` is its length from there on.
    const table: number[][] = [];
    const len = (i: number, j: number) => table[i]?.[j] ?? 0;
    for (let i = endX - 1; i >= start; i--) {
      const row: number[] = [];
      table[i] = row;
      for (let j = endY - 1; j >= start; j--) {
        row[j] = alike(i, j) ? len(i + 1, j + 1) + 1 : Math.max(len(i + 1, j), len(i, j + 1));
      }
    }
    for (let i = start, j = start; i < endX && j < endY; ) {
      if (alike(i, j)) keep(i++, j++);
      else if (len(i + 1, j) >= len(i, j + 1)) i++;
      else j++;
    }
  }
  return keptX.size ? [pieces(x, keptX), pieces(y, keptY)] : null;
}

function pieces(words: string[], kept: Set<number>): Marked {
  const out = [""];
  words.forEach((word, i) => {
    const last = out.pop() as string;
    const marked = out.length % 2 === 1;
    if (marked !== kept.has(i)) out.push(last + word);
    else if (!marked) out.push(last, word);
    else {
      // The space after a run belongs to neither side.
      const run = last.trimEnd();
      out.push(run, last.slice(run.length) + word);
    }
  });
  return out;
}
