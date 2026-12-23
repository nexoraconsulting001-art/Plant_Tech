// Discounts on an order: rupees off one item's whole line (not each piece), then a percentage off what is left.
// Orders and bills from before percentages have the order's discount in rupees; it stays until it is removed or a
// percentage is typed. The server works out the same amounts (backend/routers/sales.py price_lines, gst.percent_of).
type Line = { price: number; quantity: number; discount?: number | null };

const paise = (x: number) => Math.round(x * 100 + 1e-6);

export const lineGross = (l: Line) => paise(l.price * l.quantity) / 100;

// An item's discount must be less than the item's value. One that isn't (still being typed) doesn't count, and the
// order can't be billed or shared until it is put right.
export const discountTooBig = (l: Line) => (l.discount ?? 0) > 0 && (l.discount ?? 0) >= lineGross(l);
export const lineDiscount = (l: Line) => (discountTooBig(l) ? 0 : l.discount ?? 0);
export const lineTotal = (l: Line) => l.price * l.quantity - lineDiscount(l);

// percent in up to 2 decimals, half a paisa goes up
export const percentOf = (amount: number, percent: number) => Math.round((paise(amount) * Math.round(percent * 100)) / 10000 + 1e-9) / 100;

export function orderTotals(items: Line[], discount: number, percent: number | null | undefined) {
  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const off = percent ? percentOf(subtotal, percent) : Math.min(discount, subtotal);
  return { subtotal, discount: off, itemsDiscount: items.reduce((s, i) => s + lineDiscount(i), 0), total: subtotal - off };
}

// The quantity or price of a line changed: its discount was agreed for the old one, so it goes. `discount_was` lets
// the order say so until a new one is typed.
export function changeLine<T extends Line & { discount_was?: number }>(line: T, to: Partial<T>): T {
  const next = { ...line, ...to };
  if (!line.discount || (next.quantity === line.quantity && next.price === line.price)) return next;
  return { ...next, discount: 0, discount_was: line.discount };
}
