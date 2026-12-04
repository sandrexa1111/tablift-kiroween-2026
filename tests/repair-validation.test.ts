import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFunctionReplacement, extractSourceFunctions, identifierCheck, narrowSourceEdit } from '../packages/agent/src/repair-validation.js';

test('static identifier check rejects a new undefined event reference without executing source', () => {
  const original = 'export function read() { return document.activeElement; }';
  const analysis = identifierCheck(original);
  try {
    assert.deepEqual(analysis.compare(original), []);
    assert.deepEqual(analysis.compare('export function read() { return e.target; }'), ["Cannot find name 'e'."]);
  } finally { analysis.close(); }
});

test('repair functions keep the exact declaration and cannot insert sibling code', () => {
  const original = 'export function read() {\n  return document.activeElement;\n}';
  checkFunctionReplacement(original, original.replace('activeElement','body'));
  assert.throws(() => checkFunctionReplacement(original, original.replace('read()', 'read(e)')), /declaration/);
  assert.throws(() => checkFunctionReplacement(original, original + '\nexport function sibling() {}'), /sibling/);
});

test('coordinated source edits use only declared functions and the changed line envelope', () => {
  const source = 'export function first() {}\nfunction later() {}';
  assert.deepEqual([...extractSourceFunctions(source).functions.keys()], ['first','later']);
  assert.throws(() => extractSourceFunctions(source + '\nlater();'), /complete declaration/);
  assert.equal(extractSourceFunctions('const openers = new WeakMap();\n' + source).state, 'const openers = new WeakMap();');
  assert.throws(() => extractSourceFunctions('let shared = later();\n' + source), /complete declaration/);
  assert.throws(() => extractSourceFunctions('export let shared = null;\n' + source), /complete declaration/);
  const original = 'function first() {\n  const one = 1;\n  return one;\n}';
  const revised = original.replace('  return','  const two = 2;\n  return');
  const edit = narrowSourceEdit(original,revised,10);
  const lines = original.split('\n');
  lines.splice(edit.startLine - 10,edit.endLine - edit.startLine + 1,...edit.replacement.split('\n'));
  assert.equal(lines.join('\n'),revised);
  assert.equal(edit.endLine - edit.startLine,0);
});
