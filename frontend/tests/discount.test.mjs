// Discounts on an order (src/discount.ts), the same amounts as the server (backend/tests/test_discounts.py):
//   cd frontend && node --test --experimental-transform-types tests/discount.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

const { discountTooBig, fitDiscount, lineTotal, orderTotals, percentOf } = await import("../src/discount.ts");

const basil = { price: 30, quantity: 10, discount: 50 };
const rose = { price: 150, quantity: 1 };

test("an item's discount is off the whole line, the order's percentage after it", () => {
  assert.equal(lineTotal(basil), 250);
  assert.deepEqual(orderTotals([basil, rose], 999, 10), { subtotal: 400, discount: 40, itemsDiscount: 50, total: 360 });
  assert.equal(orderTotals([basil, rose], 20, null).total, 380); // rupees, from before percentages
  assert.equal(orderTotals([rose], 500, null).total, 0);
});

test("the percentage is worked out to the paisa", () => {
  assert.equal(percentOf(333, 15), 49.95);
  assert.equal(percentOf(0.1, 5), 0.01); // half a paisa goes up
  assert.equal(percentOf(1.3, 50), 0.65);
});

test("a changed line keeps its discount while it is worth more, then says what was removed", () => {
  const pot = { price: 300, quantity: 4, discount: 500 };
  for (const quantity of [5, 3, 2]) assert.deepEqual(fitDiscount({ ...pot, quantity }), { ...pot, quantity });
  assert.deepEqual(fitDiscount({ ...pot, quantity: 1 }), { price: 300, quantity: 1, discount: 0, discount_was: 500 });
  assert.deepEqual(fitDiscount({ ...pot, price: 125 }), { price: 125, quantity: 4, discount: 0, discount_was: 500 }); // as big as the line
  assert.deepEqual(fitDiscount(rose), rose);
});

test("a discount as big as the line is refused and not counted", () => {
  assert.ok(discountTooBig({ price: 30, quantity: 1, discount: 30 }));
  assert.ok(!discountTooBig({ price: 30, quantity: 1, discount: 29.99 }));
  assert.equal(lineTotal({ price: 30, quantity: 1, discount: 50 }), 30);
});
