import type { components } from "../contracts/standard-v1";

type Product = components["schemas"]["Product"];

export function shopOfferings(product: Product) {
  const available = product.variants.filter(item => item.available);
  const differentFlavours = new Set(available.map(item => item.flavour)).size > 1;
  // Legacy products retain every offering until they are converted individually.
  return available.map(item => ({
    id: item.id,
    name: available.length > 1
      ? item.name + (differentFlavours && !item.name.toLocaleLowerCase().includes(item.flavour.toLocaleLowerCase()) ? ` · ${item.flavour}` : "")
      : null,
    unitMinor: item.unitMinor,
  }));
}
