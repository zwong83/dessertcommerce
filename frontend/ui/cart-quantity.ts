import type { components } from "../contracts/standard-v1";

type Cart = components["schemas"]["Cart"];
type Write = (id: string, quantity: number, version: number) => Promise<{ cart: Cart; conflict: boolean }>;

export function cartQueue(
  initial: Cart,
  write: Write,
  reload: () => Promise<Cart>,
  render: (cart: Cart, saving: boolean, error?: string) => void,
) {
  let saved = initial;
  const wanted = new Map<string, number>();

  function preview() {
    const lines = saved.lines
      .map(line => ({ ...line, quantity: wanted.get(line.variantId) ?? line.quantity }))
      .filter(line => line.quantity > 0);
    const referenceSubtotalMinor = lines.reduce((total, line) => total + line.unitMinor * line.quantity, 0);
    render({ ...saved, lines, referenceSubtotalMinor }, true);
  }

  return async function setQuantity(id: string, quantity: number) {
    // All lines share one cart version. Keep the latest intent per line while a write is in flight.
    const sending = wanted.size > 0;
    wanted.set(id, quantity);
    preview();
    if (sending) return;

    try {
      while (wanted.size) {
        const [variant, target] = wanted.entries().next().value!;
        const result = await write(variant, target, saved.version);
        saved = result.cart;
        if (result.conflict) {
          wanted.clear();
          render(saved, false, "Your cart changed on another device. Check the current quantities.");
          return;
        }
        if (wanted.get(variant) === target) wanted.delete(variant);
        if (wanted.size) preview();
      }
      render(saved, false);
    } catch {
      // A lost response may still have been committed. Reconcile before the next edit.
      saved = await reload().catch(() => saved);
      wanted.clear();
      render(saved, false, "Couldn’t confirm your changes. Check the quantities and try again.");
    }
  };
}
