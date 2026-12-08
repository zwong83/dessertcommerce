const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** Keep historic offering details without repeating the product's display name. */
export function distinctProductDetails(product: string, ...details: string[]): string {
  const seen = new Set([normalize(product)]);
  return details.filter(detail => {
    const key = normalize(detail);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(" · ");
}

export function productLabel(product: string, variant: string, flavour = ""): string {
  const internalDefault = normalize(product) === normalize(variant) && normalize(flavour) === "standard";
  const suffix = distinctProductDetails(product, variant, internalDefault ? "" : flavour);
  return product + (suffix ? ` · ${suffix}` : "");
}
