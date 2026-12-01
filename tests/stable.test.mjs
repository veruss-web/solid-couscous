import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';

const { reuseRows, rowEqual, shallowEqual } = load('lib/stable');

const cat = (id, name = 'Mie', color = '#f00') => ({ id, name, color });
const prod = (id, over = {}) => ({ id, name: `P${id}`, price: 10000, stock: 5, is_active: true, category_id: 'c1', categories: cat('c1'), ...over });

test('shallowEqual compares keys and values by identity', () => {
  assert.equal(shallowEqual({ a: 1, b: 'x' }, { a: 1, b: 'x' }), true);
  assert.equal(shallowEqual({ a: 1 }, { a: 1, b: 2 }), false);
  assert.equal(shallowEqual({ a: 1 }, { a: 2 }), false);
  assert.equal(shallowEqual({ a: undefined }, { b: undefined }), false);
});

test('rowEqual accepts an equal joined category object and rejects any changed value', () => {
  assert.equal(rowEqual(prod('1'), prod('1')), true);
  assert.equal(rowEqual(prod('1'), prod('1', { stock: 4 })), false);
  assert.equal(rowEqual(prod('1'), prod('1', { categories: cat('c1', 'Mie Ayam') })), false);
  assert.equal(rowEqual(prod('1'), prod('1', { categories: null })), false);
  assert.equal(rowEqual(prod('1', { tags: ['a'] }), prod('1', { tags: ['a'] })), false, 'arrays are never assumed equal');
});

test('reuseRows returns the very same array when nothing changed', () => {
  const prev = [prod('1'), prod('2')];
  const next = [prod('1'), prod('2')];
  assert.equal(reuseRows(prev, next), prev);
});

test('reuseRows keeps unchanged row objects and replaces only the changed one', () => {
  const prev = [prod('1'), prod('2'), prod('3')];
  const next = [prod('1'), prod('2', { stock: 0 }), prod('3')];
  const merged = reuseRows(prev, next);
  assert.notEqual(merged, prev);
  assert.equal(merged[0], prev[0]);
  assert.equal(merged[2], prev[2]);
  assert.equal(merged[1], next[1]);
  assert.deepEqual(merged, next);
});

test('reuseRows follows the new order, additions and deletions exactly', () => {
  const prev = [prod('1'), prod('2'), prod('3')];
  assert.deepEqual(reuseRows(prev, [prod('3'), prod('1')]), [prod('3'), prod('1')]);
  assert.deepEqual(reuseRows(prev, [prod('1'), prod('2'), prod('3'), prod('4')]), [prod('1'), prod('2'), prod('3'), prod('4')]);
  assert.deepEqual(reuseRows(prev, []), []);
  assert.deepEqual(reuseRows([], [prod('9')]), [prod('9')]);
  const reordered = reuseRows(prev, [prod('3'), prod('1'), prod('2')]);
  assert.equal(reordered[0], prev[2]);
  assert.equal(reordered[1], prev[0]);
  assert.equal(reordered[2], prev[1]);
});

test('reuseRows never returns stale values: the content always equals next', () => {
  const prev = [prod('1', { price: 15000 })];
  const next = [prod('1', { price: 16000 })];
  assert.equal(reuseRows(prev, next)[0].price, 16000);
});
