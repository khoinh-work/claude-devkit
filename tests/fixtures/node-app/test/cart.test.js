import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total, applyDiscount } from '../src/cart.js';

test('total sums price * qty', () => {
  assert.equal(total([{ price: 10, qty: 2 }, { price: 5, qty: 1 }]), 25);
});

test('applyDiscount takes a percentage off', () => {
  assert.equal(applyDiscount(200, 10), 180);
});
