import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { columns, rows, readGrid, creditRows, fps } from '../rows.mjs';

const bytes = await readFile(new URL('../grid.bin', import.meta.url));

test('grid.bin holds the complete 59 × 24 grid, with no partial frame', () => {
  const grid = readGrid(bytes);
  assert.equal(grid.duration, 3286 / fps);
  assert.throws(() => readGrid(bytes.subarray(1)), /Invalid grid/);
  assert.deepEqual(grid.rows(-1), grid.rows(0));
  assert.deepEqual(grid.rows(3286), grid.rows(3285));
  const sample = grid.rows(18 * fps);
  assert.equal(sample.length, rows);
  assert.ok(sample.every(line => line.length === columns && /^[⬛⬜]+$/u.test(line)));
  assert.ok(sample.join('').includes('⬜') && sample.join('').includes('⬛'));
});

test('row boundaries are not byte-aligned and the last bit belongs to row 24', () => {
  const bits = Buffer.alloc(bytes.length);
  bits[0] = 1;
  bits[7] = 8;
  bits[176] = 128;
  const grid = readGrid(bits);
  const lines = grid.rows(0);
  assert.equal(lines[0], '⬜' + '⬛'.repeat(58));
  assert.equal(lines[1], lines[0]);
  assert.equal(lines[23], '⬛'.repeat(58) + '⬜');
  assert.equal(grid.rows(1)[0], '⬛'.repeat(columns));
});

test('credits appear together and every window has a visible fragment', () => {
  const lines = creditRows(word => word.length * 9);
  assert.equal(lines.length, rows);
  assert.ok(lines.every(line => /^⬛\S*⬛$/u.test(line)));
  assert.match(lines[21], /Address⬛Bar/);
  assert.match(lines[22], /minaminao/);
});
