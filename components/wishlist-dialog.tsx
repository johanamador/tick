"use client";

import { useState, type FormEvent } from "react";
import { Link2, LoaderCircle, Pencil, Plus, Store, Trash2, X } from "lucide-react";
import { CompactSelect } from "./compact-select";
import { useLanguage } from "./language-provider";
import { Modal } from "./modal";
import { TagInput } from "./tag-input";
import { WishlistPhoto } from "./wishlist-photo";
import {
  defaultWishSites,
  priceInCents,
  shopFor,
  shoppingUrl,
  wishCurrencies,
  wishInput,
  wishLinkLimit,
  wishPriceLimit,
  wishSiteInput,
  type Wish,
  type WishInput,
  type WishSite,
} from "@/lib/wishlist";

function fromCents(cents?: number | null) {
  return cents == null ? "" : String(cents / 100);
}

export function WishlistDialog({
  item,
  categories,
  onClose,
  onSave,
}: {
  item?: Wish;
  categories: string[];
  onClose: () => void;
  onSave: (
    id: string,
    draft: WishInput,
    image?: string | null,
  ) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(item?.title ?? "");
  const [selected, setSelected] = useState(item?.categories ?? []);
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [currency, setCurrency] = useState<WishInput["currency"]>(
    item?.currency ?? "PEN",
  );
  const [pricing, setPricing] = useState(
    item && item.price_min_cents !== item.price_max_cents ? "range" : "fixed",
  );
  const [fixed, setFixed] = useState(
    item?.price_min_cents === item?.price_max_cents
      ? fromCents(item?.price_min_cents)
      : "",
  );
  const [min, setMin] = useState(fromCents(item?.price_min_cents));
  const [max, setMax] = useState(fromCents(item?.price_max_cents));
  const [links, setLinks] = useState(item?.links.length ? item.links : [""]);
  const [image, setImage] = useState<string | null>();
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = saving || reading;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const low = priceInCents(pricing === "fixed" ? fixed : min);
    const high = pricing === "fixed" ? low : priceInCents(max);
    const urls = links.map((link) => link.trim()).filter(Boolean);
    let issue = "";
    if (
      [low, high].some(
        (value) =>
          value !== null && (!Number.isFinite(value) || value > wishPriceLimit),
      )
    )
      issue = "Enter a valid price with up to two decimal places.";
    else if (low !== null && high !== null && high < low)
      issue = "The maximum is below the minimum.";
    else if (urls.some((value) => !shoppingUrl(value)))
      issue = "Enter an HTTPS link for each store.";
    const result = wishInput.safeParse({
      title,
      categories: selected,
      notes,
      currency,
      price_min_cents: low,
      price_max_cents: high,
      links: urls,
    });
    if (issue || !result.success) {
      setError(issue || "Check the title and content.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSave(id, result.data, image);
    } catch {
      setError("Could not save the wish. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t(item ? "Edit wish" : "Add wish")}
      onClose={() => !busy && onClose()}
      wide
    >
      <form
        className="manual-form wish-form"
        onChange={() => {
          if (error) setError("");
        }}
        onSubmit={(event) => void submit(event)}
      >
        <fieldset disabled={saving}>
          <label className="field-label">
            {t("Title")}
            <input
              className="form-field"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={160}
              autoFocus
            />
          </label>
          <WishlistPhoto
            image={image === undefined ? item?.image_url : image}
            disabled={saving}
            onChange={setImage}
            onReading={setReading}
          />
          <TagInput
            value={selected}
            onChange={setSelected}
            suggestions={categories}
            categories
          />
          <div className="wish-pricing">
            <div className="wish-price-options">
              <div>
                <label htmlFor="wish-pricing" className="field-label">
                  {t("Price type")}
                </label>
                <CompactSelect
                  id="wish-pricing"
                  label={t("Price type")}
                  value={pricing}
                  onValueChange={setPricing}
                  options={[
                    { value: "fixed", label: t("Fixed price") },
                    { value: "range", label: t("Price range") },
                  ]}
                />
              </div>
              <div>
                <label htmlFor="wish-currency" className="field-label">
                  {t("Currency")}
                </label>
                <CompactSelect
                  id="wish-currency"
                  label={t("Currency")}
                  value={currency}
                  onValueChange={(value) =>
                    setCurrency(value as WishInput["currency"])
                  }
                  options={wishCurrencies.map((value) => ({
                    value,
                    label: value,
                  }))}
                />
              </div>
            </div>
            {pricing === "fixed" ? (
              <label className="field-label">
                {t("Price")}
                <input
                  className="form-field"
                  value={fixed}
                  onChange={(event) => setFixed(event.target.value)}
                  inputMode="decimal"
                  maxLength={12}
                  placeholder={t("Optional")}
                />
              </label>
            ) : (
              <div className="wish-price-options">
                <label className="field-label">
                  {t("Minimum price")}
                  <input
                    className="form-field"
                    value={min}
                    onChange={(event) => setMin(event.target.value)}
                    inputMode="decimal"
                    maxLength={12}
                  />
                </label>
                <label className="field-label">
                  {t("Maximum price")}
                  <input
                    className="form-field"
                    value={max}
                    onChange={(event) => setMax(event.target.value)}
                    inputMode="decimal"
                    maxLength={12}
                  />
                </label>
              </div>
            )}
          </div>
          <fieldset className="wish-links-fields">
            <legend>{t("Where to buy")}</legend>
            {links.map((value, index) => (
              <div className="wish-link-field" key={index}>
                <Link2 size={15} aria-hidden="true" />
                <input
                  className="form-field"
                  aria-label={t("Store link {number}", { number: index + 1 })}
                  type="url"
                  placeholder="https://"
                  maxLength={1600}
                  value={value}
                  onChange={(event) =>
                    setLinks(
                      links.map((link, i) =>
                        i === index ? event.target.value : link,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("Remove link {number}", { number: index + 1 })}
                  disabled={links.length === 1 && !value}
                  onClick={() =>
                    setLinks(
                      links.length === 1
                        ? [""]
                        : links.filter((_, i) => i !== index),
                    )
                  }
                >
                  <X size={15} />
                </button>
              </div>
            ))}
            {links.length < wishLinkLimit && (
              <button
                type="button"
                className="text-button"
                onClick={() => setLinks([...links, ""])}
              >
                <Plus size={14} /> {t("Add link")}
              </button>
            )}
          </fieldset>
          <div className="wish-notes-field">
            <label htmlFor="wish-notes" className="field-label">{t("Wish notes")}</label>
            <textarea
              id="wish-notes"
              className="form-field"
              rows={3}
              value={notes}
              maxLength={2000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </fieldset>
        {error && (
          <p className="wish-error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="modal-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={onClose}
          >
            {t("Cancel")}
          </button>
          <button className="button primary" disabled={busy || !title.trim()}>
            {saving && <LoaderCircle size={14} className="spin" />}
            {t("Save wish")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function WishlistSiteDialog({
  sites,
  available,
  onClose,
  onSave,
  onDelete,
}: {
  sites: WishSite[];
  available: boolean;
  onClose: () => void;
  onSave: (site: WishSite) => Promise<void>;
  onDelete: (domain: string) => Promise<void>;
}) {
  const { t, locale } = useLanguage();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [editor, setEditor] = useState<WishSite | "new">();
  const [confirming, setConfirming] = useState(false);
  const [logo, setLogo] = useState<string | null>();
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = saving || reading;
  const editing = editor === "new" ? undefined : editor;
  const canDelete =
    editing && !defaultWishSites.some((site) => site.domain === editing.domain);
  const title = confirming
    ? "Delete shopping site?"
    : editing ? "Edit shopping site" : editor ? "Add shopping site" : "Shopping sites";
  const defaultLogo = editing ? shopFor("https://" + editing.domain)?.logo : null;
  const customLogo = logo === undefined ? editing?.logo_data : logo;
  const catalog = new Map(
    [...defaultWishSites, ...sites].map((site) => [site.domain, site]),
  );

  function openEditor(site: WishSite | "new") {
    setEditor(site);
    setName(site === "new" ? "" : site.name);
    setDomain(site === "new" ? "" : site.domain);
    setLogo(undefined);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = wishSiteInput.safeParse({ name, domain, logo_data: logo });
    if (!result.success) {
      setError("Enter a name and a valid site domain.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onSave(result.data);
      setEditor(undefined);
    } catch {
      setError("Could not save the site. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function removeSite() {
    if (!editing || !canDelete || busy) return;
    setSaving(true);
    setError("");
    try {
      await onDelete(editing.domain);
      setConfirming(false);
      setEditor(undefined);
    } catch {
      setError("Could not delete the site. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={t(title)}
      onClose={() => !busy && onClose()}
    >
      {available && confirming && editing ? (
        <div className="manual-form">
          <p>{t("Remove {name} from your shopping sites? Product links will still work.", { name: editing.name })}</p>
          {error && <p className="wish-error" role="alert">{t(error)}</p>}
          <div className="modal-actions">
            <button
              type="button"
              className="button"
              autoFocus
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setError("");
              }}
            >
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => void removeSite()}
            >
              {saving && <LoaderCircle size={14} className="spin" />}
              {t("Delete site")}
            </button>
          </div>
        </div>
      ) : available && editor ? (
        <form
          className="manual-form wish-site-form"
          onSubmit={(event) => void submit(event)}
        >
          <label htmlFor="wish-site-name">{t("Site name")}</label>
          <input
            id="wish-site-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            required
            disabled={saving}
            autoFocus
          />
          <label htmlFor="wish-site-domain">{t("Domain or URL")}</label>
          <input
            id="wish-site-domain"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            placeholder="ejemplo.pe"
            maxLength={1600}
            required
            disabled={busy || !!editing}
          />
          <WishlistPhoto
            image={customLogo ?? defaultLogo}
            logo
            removeLabel={
              defaultLogo ? (customLogo ? t("Restore default icon") : null) : undefined
            }
            disabled={saving}
            onChange={setLogo}
            onReading={setReading}
          />
          {error && (
            <p className="wish-error" role="alert">
              {t(error)}
            </p>
          )}
          <div className="modal-actions">
            {canDelete && (
              <button
                type="button"
                className="button danger wish-site-delete"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setConfirming(true);
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                {t("Delete site")}
              </button>
            )}
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => setEditor(undefined)}
            >
              {t("Cancel")}
            </button>
            <button
              className="button primary"
              disabled={busy || !name.trim() || !domain.trim()}
            >
              {t("Save site")}
            </button>
          </div>
        </form>
      ) : available ? (
        <div className="manual-form">
          <ul className="wish-site-list" aria-label={t("Shopping sites")}>
            {[...catalog.values()]
              .sort((a, b) => a.name.localeCompare(b.name, locale))
              .map((site) => {
                const icon = shopFor("https://" + site.domain, sites)?.logo;
                return (
                  <li key={site.domain}>
                    <span className="wish-shop" aria-hidden="true">
                      {icon ? (
                        <img className="wish-shop-logo" src={icon} alt="" />
                      ) : (
                        <Store size={15} />
                      )}
                    </span>
                    <div className="wish-site-label">
                      <strong>{site.name}</strong>
                      <span>{site.domain}</span>
                    </div>
                    <button
                      type="button"
                      className="button small"
                      aria-label={t("Edit {name}", { name: site.name })}
                      onClick={() => openEditor(site)}
                    >
                      <Pencil size={13} aria-hidden="true" />
                      {t("Edit")}
                    </button>
                  </li>
                );
              })}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => openEditor("new")}
            >
              <Plus size={15} aria-hidden="true" />
              {t("Add shopping site")}
            </button>
          </div>
        </div>
      ) : (
        <div className="manual-form">
          <p>
            {t(
              "Apply the shopping sites migration in Supabase to save custom sites.",
            )}
          </p>
        </div>
      )}
    </Modal>
  );
}
