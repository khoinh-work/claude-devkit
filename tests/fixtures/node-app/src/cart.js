// Tiny cart module used as an end-to-end fixture for devkit.
export function total(items) {
  let sum = 0;
  for (const it of items) sum += it.price * it.qty;
  return sum;
}

export function applyDiscount(amount, percent) {
  return amount - (amount * percent) / 100;
}
