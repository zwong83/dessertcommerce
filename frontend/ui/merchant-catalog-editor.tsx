"use client";

import { RecordFacts } from "./record-facts";
import { LoadingToast } from "@/ui/loading-toast";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogueProblem, useCatalogueCommand } from "./merchant-catalog";
import { ErrorMessage } from "./error-message";
import { Icon } from "./icons";
import { GalleryEditor, SavedGallery } from "./merchant-catalog-gallery";
import {
  CatalogueError, addStagedPhoto, cataloguePath, maxPhotos, movePhoto, photoIssue, publicationActions,
  readProduct, stagePhoto, statusNames, updateProduct,
  type FieldIssues, type MerchantSession, type Product, type ProductStatus,
} from "./merchant-catalog-model";

import { ProductBasicsFields, ProductCategoryPicker } from "./merchant-product-wizard";
import { editorBasicsIssues, flatProductInput, productBasics } from "./merchant-product-wizard-model";
import { readCatalogue } from "./merchant-catalog-filters";

function EditProduct({ product: initialProduct, session }: { product: Product; session: MerchantSession }) {
  const [saved, setSaved] = useState(initialProduct);
  const [basics, setBasics] = useState(() => productBasics(saved));
  const [category, setCategory] = useState(saved.category ?? "");
  const [categories, setCategories] = useState<string[]>(saved.category ? [saved.category] : []);
  const [ids, setIds] = useState(saved.imageRefs);
  const [target, setTarget] = useState<ProductStatus | null>(null);
  const [localIssues, setLocalIssues] = useState<FieldIssues>({});
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<Product | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<CatalogueError | null>(null);
  const compareRequest = useRef<AbortController | null>(null);
  const statusRegion = useRef<HTMLParagraphElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const publicationButton = useRef<HTMLButtonElement | null>(null);
  const command = useCatalogueCommand(session);
  const archived = saved.status === "ARCHIVED";
  const action = publicationActions[saved.status].find(item => item.to === target);
  const dirty = category !== (saved.category ?? "")
    || JSON.stringify(basics) !== JSON.stringify(productBasics(saved)) || JSON.stringify(ids) !== JSON.stringify(saved.imageRefs);
  const locked = command.busy || !!command.retry;
  const atRisk = dirty || locked || conflict;
  const issues = { ...localIssues };
  if (command.error) {
    for (const { field } of command.error.problem?.fieldErrors ?? []) {
      issues[field] = command.error.message;
    }
  }


  useEffect(() => {
    if (target) confirmButton.current?.focus();
  }, [target]);

  useEffect(() => {
    const controller = new AbortController();
    void readCatalogue(controller.signal).then(products => {
      if (!controller.signal.aborted) setCategories([...new Set(products.map(product => product.category).filter((value): value is string => !!value))].sort());
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!atRisk) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  useEffect(() => () => compareRequest.current?.abort(), []);

  function loadSaved(product: Product) {
    setSaved(product);
    setBasics(productBasics(product));
    setCategory(product.category ?? "");
    setIds(product.imageRefs);
    setTarget(null);
    setLatest(null);
    setConflict(false);
    setCheckError(null);
    setLocalIssues({});
  }

  function clearIssues() {
    setLocalIssues({});
    command.clearError();
  }

  async function checkLatest() {
    if (compareRequest.current) return;
    const controller = new AbortController();
    compareRequest.current = controller;
    setChecking(true);
    setCheckError(null);
    try {
      const product = await readProduct(saved.id, controller.signal);
      if (!controller.signal.aborted) setLatest(product);
    } catch (failure) {
      if (!controller.signal.aborted && failure instanceof CatalogueError) setCheckError(failure);
    } finally {
      compareRequest.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || archived || conflict) return;
    clearIssues();
    setNotice("");
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const status = submitter === confirmButton.current && action ? action.to : saved.status;
    const nextIssues = editorBasicsIssues(saved, basics, status, category);
    if (Object.keys(nextIssues).length) {
      setLocalIssues(nextIssues);
      return;
    }
    const input = flatProductInput(basics, category, status, ids);
    const key = crypto.randomUUID();
    void command.execute({ label: "Retry product save", run: async csrfToken => {
      try {
        const product = await updateProduct(saved.id, saved.version, input, csrfToken, key);
        loadSaved(product);
        setNotice(`Product saved. Status: ${statusNames[product.status]}.`);
        statusRegion.current?.focus();
      } catch (failure) {
        if (failure instanceof CatalogueError && failure.problem?.code === "VERSION_CONFLICT") setConflict(true);
        throw failure;
      }
    } });
  }

  function upload(file: File, index: number | null) {
    if (locked || archived || conflict || (index === null && ids.length >= maxPhotos)) return;
    clearIssues();
    setNotice("");
    const issue = photoIssue(file);
    if (issue) {
      setLocalIssues({ imageRefs: issue });
      return;
    }
    const key = crypto.randomUUID();
    void command.execute({ label: "Retry photo upload", canSetAside: true, run: async csrfToken => {
      const media = await stagePhoto(saved.id, file, csrfToken, key);
      setIds(current => addStagedPhoto(current, media.id, index));
      setNotice("Photo staged. Save the product to apply the gallery.");
      statusRegion.current?.focus();
    } });
  }

  function changeGallery(next: string[], message: string) {
    clearIssues();
    setIds(next);
    setNotice(message);
  }

  return (
    <>
      <p className="product-breadcrumb"><Link href={cataloguePath} onNavigate={event => {
        if (atRisk && !window.confirm("Leave the editor and lose unsaved changes or pending retries?")) event.preventDefault();
      }}>← Back to catalogue</Link></p>
      <div className="page-heading product-editor-heading"><div><p className="eyebrow">Catalogue / Product editor</p><h1>{saved.name}</h1><p>Manage the details, price and photos your customers see.</p></div>
        <div className="product-editor-meta"><span className="product-status" data-status={saved.status}>{statusNames[saved.status]}</span><span>Version {saved.version}</span>{dirty && <span className="product-unsaved">Unsaved changes</span>}</div>
      </div>
      <nav className="product-section-nav" aria-label="Product sections"><a href="#product-details">Details</a><a href="#imageRefs">Photos</a><a href="#publication">Publication</a></nav>
      <p className={notice ? "product-notice" : "visually-hidden"} ref={statusRegion} tabIndex={-1} role="status">{notice}</p>
      {command.error && <CatalogueProblem error={command.error} focus>
        {!conflict && !command.retry && <p>Your draft remains in the editor.</p>}
      </CatalogueProblem>}
      {!!Object.keys(issues).length && (
          <ErrorMessage key={JSON.stringify(issues)} focus={!command.error}>
            <p>Review the highlighted fields.</p>
            <ul>{Object.entries(issues).map(([field, issue]) => {
              const anchor = field === "category" ? "product-details" : field === "imageRefs" ? "imageRefs" : `edit-${field}`;
              return <li key={field}><a href={"#" + anchor}>{issue}</a></li>;
            })}</ul>
          </ErrorMessage>
      )}
      {command.retry && (
        <p>{command.error?.needsSignIn ? "Sign in to the same merchant account, then retry." :
          "The result could not be confirmed. Retry to recover the outcome of the same request."}{" "}
          <button type="button" disabled={command.busy} onClick={() => command.retry && void command.execute(command.retry)}>
            {command.retry.label}
          </button>{" "}
          {command.retry.canSetAside && (
            <button type="button" disabled={command.busy} onClick={() => {
              command.setAside();
              setNotice("Upload set aside. The draft gallery is unchanged.");
              statusRegion.current?.focus();
            }}>Set aside upload</button>
          )}
        </p>
      )}
      {conflict && (
        <section className="surface product-conflict" aria-labelledby="version-conflict">
          <h3 id="version-conflict">A newer version is saved</h3>
          <p>Your edits are still below. Review the latest version before deciding whether to discard your draft.</p>
          <button type="button" disabled={checking} onClick={() => void checkLatest()}>Check latest version</button>
          {checking && <LoadingToast>Checking latest version…</LoadingToast>}
          {checkError && <CatalogueProblem error={checkError} />}
          {latest && (
            <div>
              <RecordFacts items={[
                ["Product name", latest.name], ["Category", latest.category ?? "Uncategorized"],
                ["Publication status", statusNames[latest.status]], ["Version", latest.version],
              ]} />
              <details>
                <summary>Review latest details and saved gallery</summary>
                <RecordFacts items={[
                  ["Unit price", latest.unitMinor === null ? "Not set" : `RM ${(latest.unitMinor / 100).toFixed(2)}`],
                  ["Catering minimum", latest.cateringEnabled ? latest.cateringMinQuantity : "Not included in catering"],
                ]} />
                {latest.description && <p>{latest.description}</p>}
                <SavedGallery productId={saved.id} ids={latest.imageRefs} />
              </details>
              <button type="button" disabled={checking} onClick={() => {
                clearIssues();
                loadSaved(latest);
                setNotice(`Loaded version ${latest.version}.`);
                statusRegion.current?.focus();
              }}>Discard my edits and load version {latest.version}</button>
            </div>
          )}
        </section>
      )}
      <form className="product-editor-form" onSubmit={submit} noValidate>
        <fieldset disabled={locked || archived} className="product-fieldset-reset">
          <legend className="visually-hidden">Edit product</legend>
          <div className="product-editor-layout"><div className="product-editor-main">
          <section id="product-details" className="surface product-editor-section" aria-labelledby="product-details-heading">
          <div className="product-section-heading"><span className="product-section-icon"><Icon name="cake" size={22} /></span><div><h2 id="product-details-heading">Product details</h2><p>The essentials for your menu.</p></div></div>
          <div className="wizard-basics-fields">
            <ProductCategoryPicker value={category} categories={categories} issue={issues.category}
              change={value => { setCategory(value); clearIssues(); }} disabled={locked || archived} />
            <ProductBasicsFields prefix="edit" value={basics} issues={issues} showPreparation
              change={value => { setBasics(current => ({ ...current, ...value })); clearIssues(); }} />
          </div>
          </section>
          <fieldset disabled={conflict} className="product-fieldset-reset">
            <GalleryEditor productId={saved.id} ids={ids} savedIds={saved.imageRefs}
              onUpload={upload} onMove={(from, to) => changeGallery(movePhoto(ids, from, to), `Photo moved to position ${to + 1}.`)}
              onRemove={index => changeGallery(ids.filter((_, position) => index !== position), `Photo ${index + 1} removed from the draft.`)}
              issue={issues.imageRefs} busy={command.busy} />
          </fieldset>
          {!archived && <div className="surface product-save-bar"><div><strong>{dirty ? "Ready to save your changes?" : "Your product is up to date"}</strong><p>Save details and photos. Publication status stays the same.</p></div><button type="submit" disabled={conflict}><Icon name="check" size={16} />{command.busy ? "Working…" : "Save product"}</button></div>}
          </div>
          <aside className="surface product-publication" aria-labelledby="publication">
            <p className="eyebrow">Visibility</p><h2 id="publication">Publication</h2>
            <div className="product-publication-status"><span>Saved status</span><span className="product-status" data-status={saved.status}>{statusNames[saved.status]}</span></div>
            {archived ? <p>Archived products are read-only.</p> : (
              <>
                <p className="product-section-help">Choose an action, then confirm. This also saves your details, price and photos.</p>
                <div className="product-publication-actions">
                  {publicationActions[saved.status].map(item => (
                    <button className="button-secondary" data-destructive={item.to === "ARCHIVED" || undefined} key={item.to} type="button" disabled={conflict} aria-pressed={item.to === target}
                      onClick={event => { publicationButton.current = event.currentTarget; setTarget(item.to); }}>{item.label}</button>
                  ))}
                </div>
                {action && (
                  <div className="product-publication-confirm">
                    <p id="publication-effect">{action.effect}</p>
                    <button ref={confirmButton} type="submit" disabled={conflict} aria-describedby="publication-effect">
                      Confirm: {action.label}
                    </button>{" "}
                    <button className="button-quiet" type="button" onClick={() => { setTarget(null); publicationButton.current?.focus(); }}>Cancel publication change</button>
                  </div>
                )}
              </>
            )}
          </aside></div>
        </fieldset>
      </form>
    </>
  );
}

export function MerchantProductEditor({ productId, accountId, csrfToken }: MerchantSession & { productId: string }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<CatalogueError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void readProduct(productId, controller.signal).then(result => {
      if (!controller.signal.aborted) setProduct(result);
    }).catch((failure: CatalogueError) => {
      if (!controller.signal.aborted) setError(failure);
    });
    return () => controller.abort();
  }, [productId, attempt, csrfToken]);

  if (product) return <EditProduct product={product} session={{ accountId, csrfToken }} />;
  return (
    <>
      <p className="product-breadcrumb"><Link href={cataloguePath}>← Back to catalogue</Link></p>
      <div className="page-heading"><div><p className="eyebrow">Catalogue</p><h1>Product editor</h1></div></div>
      {error ? (
        <>
          <CatalogueProblem error={error} />
          <button type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Retry loading product</button>
        </>
      ) : <LoadingToast>Loading product…</LoadingToast>}
    </>
  );
}
