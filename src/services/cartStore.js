const CART_KEY_PREFIX = "kopiceban_cart_";

export function getCartKey(tableNumber) {
  return `${CART_KEY_PREFIX}${tableNumber}`;
}

export function getCart(tableNumber) {
  if (!tableNumber) return [];
  try {
    return JSON.parse(localStorage.getItem(getCartKey(tableNumber))) || [];
  } catch {
    return [];
  }
}

export function saveCart(cart, tableNumber) {
  if (!tableNumber) return;
  localStorage.setItem(getCartKey(tableNumber), JSON.stringify(cart));
}

export function rupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0).replace("Rp", "Rp");
}
