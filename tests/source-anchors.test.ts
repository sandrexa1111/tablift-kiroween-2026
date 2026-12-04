import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyAnchoredEdits } from '../packages/agent/src/source-anchors.js';

// ── positive: single edit ─────────────────────────────────────────────────────

test('single edit replaces the matched region', () => {
  const result = applyAnchoredEdits('hello world', [{ before: 'world', after: 'earth' }]);
  assert.equal(result, 'hello earth');
});

test('edit at the start of the string', () => {
  const result = applyAnchoredEdits('foo bar baz', [{ before: 'foo', after: 'qux' }]);
  assert.equal(result, 'qux bar baz');
});

test('edit at the end of the string', () => {
  const result = applyAnchoredEdits('foo bar baz', [{ before: 'baz', after: 'quux' }]);
  assert.equal(result, 'foo bar quux');
});

test('edit replacing with an empty string deletes the region', () => {
  const result = applyAnchoredEdits('remove this please', [{ before: 'this ', after: '' }]);
  assert.equal(result, 'remove please');
});

test('edit replacing with a longer string', () => {
  const result = applyAnchoredEdits('short', [{ before: 'short', after: 'much longer replacement' }]);
  assert.equal(result, 'much longer replacement');
});

// ── positive: multiple edits ──────────────────────────────────────────────────

test('two non-overlapping edits are both applied', () => {
  const result = applyAnchoredEdits(
    'alpha beta gamma',
    [
      { before: 'alpha', after: 'one' },
      { before: 'gamma', after: 'three' },
    ],
  );
  assert.equal(result, 'one beta three');
});

test('three edits applied in source order', () => {
  const src = 'A B C D';
  const result = applyAnchoredEdits(src, [
    { before: 'A', after: '1' },
    { before: 'C', after: '3' },
    { before: 'D', after: '4' },
  ]);
  assert.equal(result, '1 B 3 4');
});

test('six edits at the maximum cap', () => {
  const src = 'a b c d e f';
  const result = applyAnchoredEdits(src, [
    { before: 'a', after: '1' },
    { before: 'b', after: '2' },
    { before: 'c', after: '3' },
    { before: 'd', after: '4' },
    { before: 'e', after: '5' },
    { before: 'f', after: '6' },
  ]);
  assert.equal(result, '1 2 3 4 5 6');
});

test('offsets are resolved from the original string, not the mutated one', () => {
  // If edit 1 (before: 'AB') replaces with 'XY', a naive in-place mutator
  // might shift offsets for subsequent edits. The anchored API must not.
  const src = 'AB CD';
  const result = applyAnchoredEdits(src, [
    { before: 'AB', after: 'XY' },
    { before: 'CD', after: 'ZW' },
  ]);
  assert.equal(result, 'XY ZW');
});

test('inserting text via empty-to-content replacement around adjacent regions', () => {
  const src = 'begin middle end';
  const result = applyAnchoredEdits(src, [
    { before: 'begin', after: 'START' },
    { before: 'end', after: 'FINISH' },
  ]);
  assert.equal(result, 'START middle FINISH');
});

// ── negative: cardinality ─────────────────────────────────────────────────────

test('zero edits throws with a descriptive message', () => {
  assert.throws(
    () => applyAnchoredEdits('source', []),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /at least one edit/i);
      return true;
    },
  );
});

test('seven edits exceeds the cap and is rejected', () => {
  const src = 'a b c d e f g';
  assert.throws(
    () => applyAnchoredEdits(src, [
      { before: 'a', after: '1' },
      { before: 'b', after: '2' },
      { before: 'c', after: '3' },
      { before: 'd', after: '4' },
      { before: 'e', after: '5' },
      { before: 'f', after: '6' },
      { before: 'g', after: '7' },
    ]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /at most 6/i);
      return true;
    },
  );
});

// ── negative: source size ─────────────────────────────────────────────────────

test('source exceeding 96 KiB is rejected', () => {
  const bigSource = 'x'.repeat(96 * 1024 + 1);
  assert.throws(
    () => applyAnchoredEdits(bigSource, [{ before: 'x', after: 'y' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /98304-byte limit/);
      return true;
    },
  );
});

// ── negative: empty preimage ──────────────────────────────────────────────────

test('empty before string is rejected', () => {
  assert.throws(
    () => applyAnchoredEdits('source text', [{ before: '', after: 'replacement' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /empty preimage/i);
      return true;
    },
  );
});

// ── negative: no-op ──────────────────────────────────────────────────────────

test('no-op edit (before === after) is rejected', () => {
  assert.throws(
    () => applyAnchoredEdits('hello world', [{ before: 'hello', after: 'hello' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /no-op edit/i);
      return true;
    },
  );
});

// ── negative: missing preimage ────────────────────────────────────────────────

test('before string absent from source is rejected', () => {
  assert.throws(
    () => applyAnchoredEdits('hello world', [{ before: 'missing', after: 'x' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /preimage not found/i);
      return true;
    },
  );
});

test('error message includes the missing preimage text', () => {
  assert.throws(
    () => applyAnchoredEdits('hello world', [{ before: 'vanished', after: 'x' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert(err.message.includes('vanished'));
      return true;
    },
  );
});

// ── negative: non-unique preimage in source ───────────────────────────────────

test('before string appearing twice in source is rejected', () => {
  // uniqueIndexOf finds a second match starting at first+1
  const src = 'cat and cat';
  assert.throws(
    () => applyAnchoredEdits(src, [{ before: 'cat', after: 'dog' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /non-unique/i);
      // Error must report both offsets found
      assert(err.message.includes('0'));
      assert(err.message.includes('8'));
      return true;
    },
  );
});

test('second-search starts at offset+1, not offset+needle.length, catching overlapping occurrences', () => {
  // 'aa' in 'aaa' — first at 0, second search starts at 1 and finds 'aa' at 1.
  const src = 'aaa rest';
  assert.throws(
    () => applyAnchoredEdits(src, [{ before: 'aa', after: 'bb' }]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /non-unique/i);
      return true;
    },
  );
});

// ── negative: duplicate before strings across edits ──────────────────────────

test('two edits with identical before strings are rejected', () => {
  assert.throws(
    () => applyAnchoredEdits('hello world', [
      { before: 'hello', after: 'hi' },
      { before: 'hello', after: 'hey' },
    ]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /duplicate preimage/i);
      return true;
    },
  );
});

// ── negative: overlapping edits ───────────────────────────────────────────────

test('directly overlapping edits are rejected', () => {
  // 'hello world': 'hello w' starts at 0, 'lo world' starts at 3 — overlaps
  assert.throws(
    () => applyAnchoredEdits('hello world', [
      { before: 'hello w', after: 'x' },
      { before: 'lo world', after: 'y' },
    ]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /overlap/i);
      return true;
    },
  );
});

test('adjacent (touching) edits are not considered overlapping', () => {
  // 'helloworld': 'hello' ends at 5, 'world' starts at 5 — no overlap
  const result = applyAnchoredEdits('helloworld', [
    { before: 'hello', after: 'greet' },
    { before: 'world', after: 'earth' },
  ]);
  assert.equal(result, 'greetearth');
});

test('edit whose span is fully inside another edit span is rejected', () => {
  // 'abcdef': 'abcde' spans [0,5), 'bcd' spans [1,4) — fully contained
  assert.throws(
    () => applyAnchoredEdits('abcdef', [
      { before: 'abcde', after: 'X' },
      { before: 'bcd', after: 'Y' },
    ]),
    (err: unknown) => {
      assert(err instanceof Error);
      assert.match(err.message, /overlap/i);
      return true;
    },
  );
});

// ── edge cases ────────────────────────────────────────────────────────────────

test('single-character source replaced entirely', () => {
  const result = applyAnchoredEdits('z', [{ before: 'z', after: 'replaced' }]);
  assert.equal(result, 'replaced');
});

test('multiline source edit preserves surrounding lines', () => {
  const src = 'line1\nline2\nline3\n';
  const result = applyAnchoredEdits(src, [{ before: 'line2', after: 'LINE_TWO' }]);
  assert.equal(result, 'line1\nLINE_TWO\nline3\n');
});

test('exactly 96 KiB source is accepted', () => {
  const src = 'a'.repeat(96 * 1024 - 1) + 'b';
  const result = applyAnchoredEdits(src, [{ before: 'b', after: 'c' }]);
  assert.equal(result.length, 96 * 1024);
  assert.equal(result.at(-1), 'c');
});
