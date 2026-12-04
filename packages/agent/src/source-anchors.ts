/**
 * Pure source-anchor edit API.
 *
 * applyAnchoredEdits locates each edit's `before` text in the original source
 * (anchored to that position in the unchanged string), substitutes it with
 * `after`, and returns the resulting string.
 *
 * All offsets are resolved against the original source so no edit can target
 * text that another edit inserted.
 *
 * Validation rules (each surfaces a precise error):
 *   - Zero edits are rejected.
 *   - More than six edits are rejected.
 *   - Source longer than 98 304 bytes (96 KiB) is rejected.
 *   - Empty `before` strings are rejected.
 *   - A `before` string not found in the source is rejected.
 *   - Duplicate `before` strings are rejected (non-unique preimages cannot be
 *     anchored unambiguously).
 *   - A `before` that appears more than once in the source is rejected (the
 *     anchor is non-unique).
 *   - A no-op edit (`before === after`) is rejected.
 *   - Overlapping source ranges are rejected (two edits whose resolved spans
 *     intersect cannot be applied independently).
 */

export type AnchoredEdit = { before: string; after: string };

/** Upper bound on source length (matches readApprovedSource file-size gate). */
const MAX_SOURCE_BYTES = 96 * 1024;

/** Maximum number of edits in one call. */
const MAX_EDITS = 6;

/**
 * Find the single occurrence of `needle` in `haystack`, starting the second
 * search at `startOffset + 1` to test for a second match.
 *
 * Returns the offset of the first occurrence, or -1 if not found.
 * Throws if `needle` appears more than once.
 */
function uniqueIndexOf(haystack: string, needle: string): number {
  const first = haystack.indexOf(needle);
  if (first === -1) return -1;
  const second = haystack.indexOf(needle, first + 1);
  if (second !== -1) {
    throw new Error(
      `Preimage is non-unique: "${needle.slice(0, 40)}${needle.length > 40 ? '…' : ''}" appears at offsets ${first} and ${second}.`
    );
  }
  return first;
}

export function applyAnchoredEdits(
  source: string,
  edits: readonly AnchoredEdit[],
): string {
  // ── basic cardinality ──────────────────────────────────────────────────────
  if (edits.length === 0) {
    throw new Error('applyAnchoredEdits requires at least one edit.');
  }
  if (edits.length > MAX_EDITS) {
    throw new Error(
      `applyAnchoredEdits accepts at most ${MAX_EDITS} edits; got ${edits.length}.`
    );
  }

  // ── source size ───────────────────────────────────────────────────────────
  const sourceBytes = Buffer.byteLength(source, 'utf8');
  if (sourceBytes > MAX_SOURCE_BYTES) {
    throw new Error(
      `Source input exceeds the ${MAX_SOURCE_BYTES}-byte limit (got ${sourceBytes} bytes).`
    );
  }

  // ── per-edit validation ───────────────────────────────────────────────────
  for (let i = 0; i < edits.length; i++) {
    const { before, after } = edits[i];

    if (before === '') {
      throw new Error(`Edit ${i}: empty preimage (before) is not allowed.`);
    }
    if (before === after) {
      throw new Error(
        `Edit ${i}: no-op edit — before and after are identical ("${before.slice(0, 40)}${before.length > 40 ? '…' : ''}").`
      );
    }
  }

  // ── duplicate before strings ──────────────────────────────────────────────
  const seenBefore = new Map<string, number>();
  for (let i = 0; i < edits.length; i++) {
    const { before } = edits[i];
    if (seenBefore.has(before)) {
      throw new Error(
        `Edit ${i}: duplicate preimage — same before string as edit ${seenBefore.get(before)}.`
      );
    }
    seenBefore.set(before, i);
  }

  // ── locate each preimage in the original source ───────────────────────────
  type Span = { index: number; end: number; editIdx: number };
  const spans: Span[] = [];

  for (let i = 0; i < edits.length; i++) {
    const { before } = edits[i];
    const index = uniqueIndexOf(source, before);
    if (index === -1) {
      throw new Error(
        `Edit ${i}: preimage not found in source — "${before.slice(0, 40)}${before.length > 40 ? '…' : ''}".`
      );
    }
    spans.push({ index, end: index + before.length, editIdx: i });
  }

  // ── overlap check ─────────────────────────────────────────────────────────
  const sorted = [...spans].sort((a, b) => a.index - b.index);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].index < sorted[i - 1].end) {
      throw new Error(
        `Edits ${sorted[i - 1].editIdx} and ${sorted[i].editIdx} overlap in the source ` +
        `(spans [${sorted[i - 1].index}, ${sorted[i - 1].end}) and [${sorted[i].index}, ${sorted[i].end})).`
      );
    }
  }

  // ── apply edits in reverse source order so earlier offsets stay valid ──────
  let result = source;
  for (const span of [...sorted].reverse()) {
    const { before, after } = edits[span.editIdx];
    result = result.slice(0, span.index) + after + result.slice(span.index + before.length);
  }

  return result;
}
