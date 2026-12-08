"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ErrorMessage } from "./error-message";
import { FileUpload } from "./file-upload";
import { Icon } from "./icons";
import { useLoadingToast } from "./loading-toast";
import { readCatalogue } from "./merchant-catalog-filters";
import {
  CatalogueError, cataloguePath, createProduct, photoIssue, photoTypes, productPagePath,
  refreshMerchantSession, stagePhoto, updateProduct, type FieldIssues, type MerchantSession,
} from "./merchant-catalog-model";
import {
  basicsIssues, canReturnToStep, prepareBatch, reviseBatch, runProductBatch,
  type ProductBatch, type ProductBasics, type WizardProduct, type WizardStep,
} from "./merchant-product-wizard-model";

const stepNames = ["Category", "Product basics", "Preview", "Complete"] as const;
const services = { create: createProduct, upload: stagePhoto, update: updateProduct };
const emptyProduct = (key: string): WizardProduct => ({
  key, name: "", price: "", description: "", cateringEnabled: true, cateringMinQuantity: "20", prepMinutes: "0", file: null,
});

export function ProductCategoryPicker({ value, categories, change, issue, disabled = false }: {
  value: string; categories: string[]; change: (value: string) => void; issue?: string; disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = categories.filter(category => category.toLocaleLowerCase().includes(value.trim().toLocaleLowerCase()));
  const isNew = !!value.trim() && !categories.some(category => category.toLocaleLowerCase() === value.trim().toLocaleLowerCase());
  const options = [...matches, ...(isNew ? [value.trim()] : [])];
  function choose(index: number) { if (disabled) return; change(options[index]); setOpen(false); setActive(-1); }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setOpen(false); setActive(-1); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); setOpen(true);
      setActive(index => {
        if (!options.length) return -1;
        if (index < 0) return event.key === "ArrowDown" ? 0 : options.length - 1;
        return (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
      });
    } else if (event.key === "Enter" && open && active >= 0 && active < options.length) {
      event.preventDefault(); choose(active);
    }
  }
  return <div className="product-field wizard-category">
    <label htmlFor={id}>Category</label>
    <div className="wizard-category-input"><Icon name="search" size={19} />
      <input id={id} role="combobox" value={value} maxLength={80} disabled={disabled} autoComplete="off"
        placeholder="Search or enter a category" aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 && active < options.length ? `${id}-option-${active}` : undefined}
        aria-invalid={!!issue} aria-describedby={`${id}-help`}
        onChange={event => { change(event.target.value); setOpen(true); setActive(-1); }} onKeyDown={keyDown}
        onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }} />
      <Icon name="chevronDown" size={17} />
    </div>
    {open && <div className="wizard-category-popup">
      {!matches.length && <p>{categories.length ? "No matching categories." : "No categories yet."} Enter a name to create one.</p>}
      <ul id={`${id}-options`} role="listbox" aria-label="Categories">
        {options.map((category, index) => <li key={`${category}-${index}`} id={`${id}-option-${index}`} role="option"
          aria-selected={active === index} onMouseDown={event => event.preventDefault()}
          onClick={() => choose(index)} onMouseEnter={() => setActive(index)}>
          {isNew && index === options.length - 1 ? <>Create “{category}”<span>New category</span></> : category}
        </li>)}
      </ul>
    </div>}
    <p id={`${id}-help`} className={issue ? "product-field-error" : "product-field-help"}>{issue ?? "Choose an existing category, or type a new one."}</p>
  </div>;
}

export function ProductBasicsFields({ value, change, issues = {}, prefix, showPreparation = false }: {
  value: ProductBasics; change: (value: Partial<ProductBasics>) => void; issues?: FieldIssues; prefix: string; showPreparation?: boolean;
}) {
  const field = (name: Exclude<keyof ProductBasics, "cateringEnabled">, label: string, props: { maxLength?: number; inputMode?: "decimal" | "numeric"; required?: boolean } = {}) => <div className="product-field">
    <label htmlFor={`${prefix}-${name}`}>{label}</label>
    <input id={`${prefix}-${name}`} value={value[name]} onChange={event => change({ [name]: event.target.value })} {...props}
      aria-invalid={!!issues[name]} aria-describedby={issues[name] ? `${prefix}-${name}-error` : undefined} />
    {issues[name] && <span className="product-field-error" id={`${prefix}-${name}-error`}>{issues[name]}</span>}
  </div>;
  return <div className="wizard-basics-fields">
    <div className="wizard-product-details">
      {field("name", "Product name", { maxLength: 120, required: true })}
      {field("price", "Price (MYR)", { maxLength: 10, inputMode: "decimal", required: true })}
    </div>
    <div className="product-field wizard-description"><label htmlFor={`${prefix}-description`}>Description <span className="wizard-optional">(optional)</span></label>
      <textarea id={`${prefix}-description`} value={value.description} rows={3} maxLength={2000}
        onChange={event => change({ description: event.target.value })} aria-invalid={!!issues.description}
        aria-describedby={issues.description ? `${prefix}-description-error` : undefined} />
      {issues.description && <span className="product-field-error" id={`${prefix}-description-error`}>{issues.description}</span>}
    </div>
    <div className="wizard-catering-options">
      <label className="wizard-catering-toggle" htmlFor={`${prefix}-cateringEnabled`}>
        <span>Include in catering</span>
        <input id={`${prefix}-cateringEnabled`} type="checkbox" role="switch" checked={value.cateringEnabled}
          onChange={event => change({ cateringEnabled: event.target.checked })}
          aria-controls={`${prefix}-catering-options`} />
      </label>
      <div id={`${prefix}-catering-options`}>
        {value.cateringEnabled
          ? field("cateringMinQuantity", "Catering minimum", { maxLength: 3, inputMode: "numeric", required: true })
          : <p className="product-field-help">Available for normal orders only.</p>}
      </div>
    </div>
    <p className="wizard-order-minimum"><Icon name="bag" size={16} />Normal orders start at 1.</p>
    {showPreparation && <details className="wizard-preparation"><summary>Preparation time</summary>
      <p className="product-field-help">Keep enough preparation time before the customer’s handoff.</p>
      {field("prepMinutes", "Preparation (minutes)", { maxLength: 5, inputMode: "numeric", required: true })}
    </details>}
  </div>;
}

function ProductPhotoPreview({ file, name }: { file: File | null; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const next = URL.createObjectURL(file); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <div className="wizard-review-photo">{url ? <img src={url} alt={name} width={88} height={88} /> : <Icon name="cake" size={30} />}</div>;
}

export function MerchantProductDraft(session: MerchantSession) {
  const [step, setStep] = useState<WizardStep>(1);
  const [category, setCategory] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoryLoadError, setCategoryLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [rows, setRows] = useState<WizardProduct[]>([emptyProduct("first")]);
  const [categoryIssue, setCategoryIssue] = useState("");
  const [issues, setIssues] = useState<Record<string, FieldIssues>>({});
  const [error, setError] = useState<CatalogueError | null>(null);
  const [busy, setBusy] = useState(false);
  const [batchStarted, setBatchStarted] = useState(false);
  const [, repaint] = useState(0);
  const batch = useRef<ProductBatch | null>(null);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLoadingToast(busy, batch.current?.publish ? "Publishing your products…" : "Saving your drafts…");
  useLoadingToast(categoriesLoading, "Loading categories…");

  useEffect(() => {
    const controller = new AbortController();
    setCategoriesLoading(true); setCategoryLoadError(false);
    void readCatalogue(controller.signal).then(products => {
      if (!controller.signal.aborted) setCategories([...new Set(products.map(product => product.category).filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b)));
    }).catch(() => { if (!controller.signal.aborted) setCategoryLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setCategoriesLoading(false); });
    return () => controller.abort();
  }, [loadAttempt]);
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (step === 4 || !(category || rows.some(row => row.name || row.price || row.file))) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [category, rows, step]);

  function changeRow(key: string, changes: Partial<WizardProduct>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
    setIssues(current => ({ ...current, [key]: {} }));
  }
  function next(event: FormEvent) {
    event.preventDefault();
    if (batchStarted) return;
    if (step === 1) {
      if (!category.trim()) { setCategoryIssue("Choose or enter a category to continue."); return; }
      const existing = categories.find(value => value.toLocaleLowerCase() === category.trim().toLocaleLowerCase());
      setCategory(existing ?? category.trim()); setCategoryIssue(""); setStep(2);
    } else if (step === 2) {
      const nextIssues = Object.fromEntries(rows.map(row => [row.key, { ...basicsIssues(row), ...(row.file && photoIssue(row.file) ? { file: photoIssue(row.file)! } : {}) }]));
      setIssues(nextIssues);
      if (Object.values(nextIssues).some(value => Object.keys(value).length)) return;
      setStep(3);
    }
  }
  async function save(publish: boolean) {
    if (inFlight.current || step !== 3) return;
    inFlight.current = true; setBusy(true); setError(null);
    if (!batch.current) batch.current = prepareBatch(category, rows, publish, () => crypto.randomUUID());
    else if (!batchStarted) batch.current = reviseBatch(batch.current, category, rows, publish, () => crypto.randomUUID());
    setBatchStarted(true);
    try {
      const token = await refreshMerchantSession(session.accountId);
      await runProductBatch(batch.current, token, services, () => repaint(value => value + 1));
      setStep(4);
    } catch (failure) {
      setError(failure instanceof CatalogueError ? failure : new CatalogueError(null, 0, "The save could not be confirmed. Retry to continue safely."));
    } finally { inFlight.current = false; setBusy(false); }
  }
  const preparedCount = batch.current?.entries.filter(entry => entry.prepared).length ?? 0;
  const publishedCount = batch.current?.entries.filter(entry => entry.published).length ?? 0;
  const invalid = Object.values(issues).some(value => Object.keys(value).length);
  const canCorrect = !!error && [400, 413, 415, 422].includes(error.status) && publishedCount === 0;

  return <div className="product-wizard">
    <nav aria-label="Add product progress"><ol className="wizard-steps">{stepNames.map((name, index) => {
      const target = (index + 1) as WizardStep;
      return <li key={name} data-current={step === target} data-complete={step > target}>
        <button type="button" disabled={!canReturnToStep(step, target, batchStarted)} aria-current={step === target ? "step" : undefined}
          aria-label={`Step ${target}: ${name}${target < step && step !== 4 ? ". Go back" : ""}`} onClick={() => setStep(target)}>
          <span className="wizard-step-number">{target}</span><span>{name}</span>
        </button></li>;
    })}</ol></nav>
    {error && <ErrorMessage key={error.message} focus><p>{error.message}</p>
      {error.needsSignIn && <p><Link href="/merchant/login" target="_blank" rel="noopener">Sign in to the same merchant account</Link>, then retry.</p>}
    </ErrorMessage>}
    {invalid && step === 2 && <ErrorMessage key={JSON.stringify(issues)}>Review the highlighted product fields before continuing.</ErrorMessage>}
    {categoryIssue && <ErrorMessage>{categoryIssue}</ErrorMessage>}
    {step < 3 && <form onSubmit={next} noValidate>
      <section className="surface wizard-stage" aria-labelledby="wizard-heading">
        <div className="wizard-stage-heading"><span className="product-section-icon"><Icon name={step === 1 ? "grid" : "cake"} size={24} /></span>
          <div><p className="eyebrow">Step {step} of 4</p><h2 id="wizard-heading" ref={heading} tabIndex={-1}>{step === 1 ? "Choose a category" : "Add your products"}</h2>
            <p>{step === 1 ? "Keep similar products together on your menu." : <>Everything in this batch belongs to <strong>{category}</strong>.</>}</p></div></div>
        {step === 1 ? <div className="wizard-category-stage">
          <ProductCategoryPicker value={category} categories={categories} issue={categoryIssue} change={value => { setCategory(value); setCategoryIssue(""); }} />
          {categoryLoadError && <p role="status">Existing categories could not be loaded. <button className="button-quiet" type="button" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></p>}
          <div className="wizard-tip"><Icon name="bag" size={20} /><div><strong>One menu, two ways to order</strong><p>Publish to your shop and choose which products to include in catering.</p></div></div>
        </div> : <div className="wizard-product-list">{rows.map((row, index) => <article className="wizard-product-card" key={row.key}>
          <div className="wizard-product-card-heading"><h3>Product {index + 1}</h3>{rows.length > 1 && !batch.current && <button type="button" className="button-quiet" onClick={() => setRows(current => current.filter(item => item.key !== row.key))}
            aria-label={`Remove product ${index + 1}`}><Icon name="close" size={17} />Remove</button>}</div>
          <div className="wizard-product-card-body">
            <div className="wizard-product-photo"><FileUpload compact label="Photo" file={row.file} onFileChange={file => changeRow(row.key, { file })}
              accept={photoTypes} maxBytes={5 * 1024 * 1024} help="JPEG, PNG or WebP · Up to 5 MiB" />
              {issues[row.key]?.file && <p className="product-field-error">{issues[row.key].file}</p>}</div>
            <ProductBasicsFields prefix={`wizard-${row.key}`} value={row} issues={issues[row.key]} change={changes => changeRow(row.key, changes)} showPreparation />
          </div></article>)}
          {!batch.current && <button type="button" className="button-secondary wizard-add-product" disabled={rows.length >= 100}
            onClick={() => setRows(current => current.length < 100 ? [...current, emptyProduct(crypto.randomUUID())] : current)}>
            <Icon name="cake" size={18} />Add another product in {category}</button>}
          {rows.length >= 100 && <p className="product-field-help">You can add up to 100 products in one batch.</p>}
        </div>}
        <div className="wizard-actions"><span>{step === 1 ? "You can change this before saving." : `${rows.length} product${rows.length === 1 ? "" : "s"} in this batch`}</span>
          <div>{step === 2 && <button type="button" className="button-secondary" onClick={() => setStep(1)}>Back</button>}
            <button type="submit" disabled={categoriesLoading && step === 1}>{step === 1 ? "Continue" : "Preview products"}<Icon name="arrow" size={17} /></button></div></div>
      </section>
    </form>}
    {step === 3 && <section className="surface wizard-stage" aria-labelledby="wizard-heading">
      <div className="wizard-stage-heading"><span className="product-section-icon"><Icon name="eye" size={24} /></span><div><p className="eyebrow">Step 3 of 4 · {category}</p>
        <h2 id="wizard-heading" ref={heading} tabIndex={-1}>Review your products</h2><p>Check the details, then decide when customers can see them.</p></div></div>
      <div className="wizard-review-list">{rows.map(row => <article className="wizard-review-row" key={row.key}><ProductPhotoPreview file={row.file} name={row.name} />
        <div className="wizard-review-copy"><h3>{row.name}</h3><p>{row.description || "No description"}</p><div className="wizard-review-meta"><span>Normal minimum: 1</span><span>{row.cateringEnabled ? `Catering minimum: ${row.cateringMinQuantity}` : "Not included in catering"}</span></div></div>
        <strong className="wizard-review-price">RM {Number(row.price).toFixed(2)}</strong></article>)}</div>
      {batchStarted && <div className="wizard-save-progress" role="status"><strong>{preparedCount} / {rows.length} drafts saved{batch.current?.publish ? ` · ${publishedCount} / ${rows.length} published` : ""}</strong>
        {error && <><p>{publishedCount ? "Some products are already visible. Retry to finish publishing the remaining products." : "Your progress is kept here. Retry to continue without creating duplicate products."}</p>
          {canCorrect && <button type="button" className="button-secondary" onClick={() => { setBatchStarted(false); setError(null); setStep(2); }}>Correct product details</button>}
          <ul>{batch.current?.entries.filter(entry => entry.product).map(entry => <li key={entry.row.key}><Link href={productPagePath(entry.product!.id)} target="_blank" rel="noopener">Open {entry.row.name}</Link></li>)}</ul></>}
      </div>}
      <div className="wizard-actions"><span><Icon name="lock" size={16} />Drafts stay private. Published products appear to customers.</span>
        <div>{!batchStarted ? <><button type="button" className="button-secondary" onClick={() => void save(false)}>Save as draft</button>
          <button type="button" onClick={() => void save(true)}>Publish products<Icon name="arrow" size={17} /></button></> : <button type="button" disabled={busy} onClick={() => void save(batch.current!.publish)}>{busy ? "Saving…" : "Retry and continue"}</button>}</div></div>
    </section>}
    {step === 4 && <section className="surface wizard-stage wizard-complete" aria-labelledby="wizard-heading">
      <span className="wizard-success-icon"><Icon name="check" size={34} /></span><p className="eyebrow">Step 4 of 4 · Complete</p>
      <h2 id="wizard-heading" ref={heading} tabIndex={-1}>{batch.current?.publish ? "Products published successfully" : "Drafts saved successfully"}</h2>
      <p>{rows.length} product{rows.length === 1 ? "" : "s"} in <strong>{category}</strong>. {batch.current?.publish ? "Customers can now find them in the shop. Products included in catering also appear in the catering menu." : "They are private until you publish them."}</p>
      <div className="wizard-complete-links"><Link className="button" href={cataloguePath}>View your products<Icon name="arrow" size={17} /></Link>
        <button className="button-secondary" type="button" onClick={() => { batch.current = null; setBatchStarted(false); setRows([emptyProduct(crypto.randomUUID())]); setCategory(""); setStep(1); setLoadAttempt(value => value + 1); }}>Add more products</button></div>
    </section>}
  </div>;
}
