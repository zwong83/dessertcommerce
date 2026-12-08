import { priceInSen, type FieldIssues, type ProductStatus, type Product, type ProductMedia } from "./merchant-catalog-model";

export type WizardStep = 1 | 2 | 3 | 4;

export function canReturnToStep(current: WizardStep, target: WizardStep, saving = false) {
  return !saving && current !== 4 && target < current;
}

export type ProductBasics = {
  name: string;
  price: string;
  description: string;
  cateringEnabled: boolean;
  cateringMinQuantity: string;
  prepMinutes: string;
};

type ProductBasicsSource = Omit<Product, "unitMinor" | "prepMinutes" | "description" | "cateringMinQuantity" | "cateringEnabled">
  & Partial<Pick<Product, "unitMinor" | "prepMinutes" | "description" | "cateringMinQuantity" | "cateringEnabled">>;

export function productBasics(product: ProductBasicsSource): ProductBasics {
  const available = product.variants.filter(variant => variant.available);
  const candidates = available.length ? available : product.variants;
  const previous = candidates.length === 1 ? candidates[0] : null;
  const unitMinor = product.unitMinor === undefined ? previous?.unitMinor : product.unitMinor;
  const prepMinutes = product.prepMinutes === undefined ? previous?.prepMinutes : product.prepMinutes;
  return {
    name: product.name, price: typeof unitMinor === "number" ? (unitMinor / 100).toFixed(2) : "",
    description: product.description ?? "", cateringMinQuantity: String(product.cateringMinQuantity ?? 20),
    cateringEnabled: product.cateringEnabled ?? true,
    prepMinutes: String(prepMinutes ?? 0),
  };
}

export function basicsIssues(value: ProductBasics): FieldIssues {
  const issues: FieldIssues = {};
  if (!value.name.trim() || value.name.trim().length > 120) issues.name = "Enter a product name of up to 120 characters.";
  if (priceInSen(value.price) === null) issues.price = "Enter a price with up to two decimal places.";
  if (value.cateringEnabled && (!/^\d+$/.test(value.cateringMinQuantity) || Number(value.cateringMinQuantity) < 1 || Number(value.cateringMinQuantity) > 999)) {
    issues.cateringMinQuantity = "Enter a whole number from 1 to 999.";
  }
  if (!/^\d+$/.test(value.prepMinutes) || Number(value.prepMinutes) > 10_080) issues.prepMinutes = "Enter whole minutes from 0 to 10,080.";
  if (value.description.trim().length > 2000) issues.description = "Keep the description within 2,000 characters.";
  return issues;
}

export function editorBasicsIssues(product: Product, value: ProductBasics, status: ProductStatus, category: string): FieldIssues {
  const issues = basicsIssues(value);
  if (status !== "LISTED" && product.unitMinor == null && product.variants.length === 0 && !value.price.trim()) delete issues.price;
  if (!category.trim()) issues.category = "Choose or enter a category.";
  if (product.unitMinor == null && product.variants.length > 1) issues.price = "This older product has several offerings. Use the individual products created from it before editing the price.";
  return issues;
}

export function flatProductInput(value: ProductBasics, category: string, status: ProductStatus, imageRefs: string[]) {
  return {
    name: value.name.trim(), category: category.trim(), status, imageRefs,
    unitMinor: priceInSen(value.price), description: value.description.trim() || null,
    cateringEnabled: value.cateringEnabled,
    ...(value.cateringEnabled ? { cateringMinQuantity: Number(value.cateringMinQuantity) } : {}),
    prepMinutes: Number(value.prepMinutes),
  };
}

export type WizardProduct = ProductBasics & { key: string; file: File | null };
export type FlatProductInput = ReturnType<typeof flatProductInput>;
export type BatchEntry = {
  row: WizardProduct;
  keys: { create: string; photo: string; save: string; publish: string };
  product: Product | null;
  media: ProductMedia | null;
  prepared: boolean;
  published: boolean;
};
export type ProductBatch = { category: string; publish: boolean; entries: BatchEntry[] };
export type BatchServices = {
  create: (input: { name: string; category: string }, token: string, key: string) => Promise<Product>;
  upload: (id: string, file: File, token: string, key: string) => Promise<ProductMedia>;
  update: (id: string, version: number, input: FlatProductInput, token: string, key: string) => Promise<Product>;
};

export function prepareBatch(category: string, products: WizardProduct[], publish: boolean, nextKey: () => string): ProductBatch {
  return { category, publish, entries: products.map(row => ({ row: { ...row }, keys: {
    create: nextKey(), photo: nextKey(), save: nextKey(), publish: nextKey(),
  }, product: null, media: null, prepared: false, published: false })) };
}

export function reviseBatch(batch: ProductBatch, category: string, products: WizardProduct[], publish: boolean, nextKey: () => string): ProductBatch {
  if (batch.entries.some(entry => entry.published)) throw new Error("A partly published batch must finish before it can be edited.");
  return { category, publish, entries: products.map(row => {
    const previous = batch.entries.find(entry => entry.row.key === row.key);
    if (!previous) return prepareBatch(category, [row], publish, nextKey).entries[0];
    const photoChanged = previous.row.file !== row.file;
    const detailsChanged = batch.category !== category
      || JSON.stringify({ ...previous.row, file: null }) !== JSON.stringify({ ...row, file: null });
    if (!photoChanged && !detailsChanged) return previous;
    return { ...previous, row: { ...row }, prepared: false, media: photoChanged ? null : previous.media, keys: {
      ...previous.keys, create: previous.product ? previous.keys.create : nextKey(),
      photo: photoChanged ? nextKey() : previous.keys.photo, save: nextKey(), publish: nextKey(),
    } };
  }) };
}

export async function runProductBatch(batch: ProductBatch, token: string, services: BatchServices, progress: () => void = () => {}) {
  // Entries retain confirmed results and command keys so an interrupted response
  // can be replayed without recreating already-saved products or photos.
  for (const entry of batch.entries) {
    if (!entry.product) {
      entry.product = await services.create({ name: entry.row.name.trim(), category: batch.category }, token, entry.keys.create);
      progress();
    }
    if (entry.row.file && !entry.media) {
      entry.media = await services.upload(entry.product.id, entry.row.file, token, entry.keys.photo);
      progress();
    }
    if (!entry.prepared) {
      entry.product = await services.update(entry.product.id, entry.product.version,
        flatProductInput(entry.row, batch.category, "DRAFT", entry.media ? [entry.media.id] : []), token, entry.keys.save);
      entry.prepared = true;
      progress();
    }
  }
  if (!batch.publish) return;
  for (const entry of batch.entries) {
    if (entry.published || !entry.product) continue;
    entry.product = await services.update(entry.product.id, entry.product.version,
      flatProductInput(entry.row, batch.category, "LISTED", entry.product.imageRefs), token, entry.keys.publish);
    entry.published = true;
    progress();
  }
}
