"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type Ref,
} from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Grid2X2,
  GripVertical,
  Heart,
  Images,
  ImageOff,
  List,
  ListFilter,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Store,
  Tag,
  Trash2,
} from "lucide-react";
import { CompactSelect } from "./compact-select";
import { FilterSearch } from "./filter-search";
import { ItemTags } from "./item-tags";
import { useLanguage } from "./language-provider";
import { Modal } from "./modal";
import { WishlistDialog, WishlistSiteDialog } from "./wishlist-dialog";
import {
  useWorkspaceRuntime,
  type WorkspaceRuntime,
} from "./workspace-runtime";
import { readPreference, writePreference } from "@/lib/preferences";
import { demoWishes } from "@/lib/wishlist-demo";
import { moveItems } from "@/lib/workspace";
import {
  shopFor,
  selectWishes,
  wishPageSize,
  wishPrice,
  wishSorts,
  wishStatuses,
  type Wish,
  type WishInput,
  type WishSite,
  type WishSort,
  type WishStatus,
  type WishSummary,
  type Wishlist,
} from "@/lib/wishlist";

const demoKey = "demo-wishlist-v1";
const demoSeedKey = "demo-wishlist-seed-v2";
const legacyDemoId = /^c455d91b-ece7-4cc4-80d6-0000000000(?:0[1-9]|1[0-9]|2[0-6])$/;
const demoSitesKey = "demo-wishlist-sites-v1";
const dragType = "text/tick-wish";
const views = [
  { value: "photos", label: "Photos view", Icon: Images },
  { value: "cards", label: "Cards view", Icon: Grid2X2 },
  { value: "list", label: "Compact list view", Icon: List },
] as const;
const sortLabels: Record<WishSort, string> = {
  manual: "Manual order",
  "price-asc": "Lowest price by currency",
  "price-desc": "Highest price by currency",
  newest: "Newest first",
  title: "Title: A–Z",
};
const columns = ["4", "6", "8"] as const;
type ViewSettings = {
  view: (typeof views)[number]["value"];
  sort: WishSort;
  columns: (typeof columns)[number];
};

function readViewSettings(): ViewSettings {
  const defaults: ViewSettings = {
    view: "cards",
    sort: "price-asc",
    columns: "6",
  };
  try {
    const setting = JSON.parse(readPreference("wishlist-view-v1") ?? "{}");
    return {
      view:
        views.find((entry) => entry.value === setting.view)?.value ??
        defaults.view,
      sort: wishSorts.find((value) => value === setting.sort) ?? defaults.sort,
      columns:
        columns.find((value) => value === setting.columns) ??
        (["2", "3"].includes(setting.columns) ? "4" : defaults.columns),
    };
  } catch {
    return defaults;
  }
}

function ordered(items: (Omit<Wish, "position"> & { category?: string })[]): Wish[] {
  return items.map((item, position) => ({
    ...item,
    position,
    categories: item.categories ?? (item.category ? [item.category] : []),
  }));
}

function loadDemoWishes(): Wish[] {
  const saved = readPreference(demoKey);
  const items = saved ? JSON.parse(saved) : [];
  if (!Array.isArray(items)) throw new Error("Invalid demo wishlist.");
  if (readPreference(demoSeedKey)) return ordered(items);
  const retained = ordered(items).filter((item) => !legacyDemoId.test(item.id));
  const merged = ordered([
    ...demoWishes,
    ...retained,
  ]);
  try {
    writePreference(demoKey, JSON.stringify(merged));
    writePreference(demoSeedKey, "1");
  } catch {
    // The preview remains usable when browser storage is unavailable.
  }
  return merged;
}

function readCategoryFilter(key: string): string[] {
  try {
    const values = JSON.parse(readPreference(key) ?? "[]");
    if (Array.isArray(values))
      return values
        .filter(
          (value) =>
            typeof value === "string" &&
            value.trim().length > 0 &&
            value.length <= 48,
        )
        .slice(0, 200);
  } catch {
    // A filter preference can be discarded independently from the wishes.
  }
  return [];
}

function WishCover({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState<string>();
  const [nonSquare, setNonSquare] = useState<string>();
  return (
    <>
      {url && failed !== url && (
        <>
          {nonSquare === url && (
            <img
              className="wish-cover-blur"
              src={url}
              alt=""
              aria-hidden="true"
              draggable={false}
            />
          )}
          <img
            className="wish-cover-image"
            src={url}
            alt=""
            loading="lazy"
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              setNonSquare(
                image.naturalWidth !== image.naturalHeight ? url : undefined,
              );
            }}
            onError={() => setFailed(url)}
          />
        </>
      )}
      <span className="cover-placeholder">
        {failed === url && url ? (
          <ImageOff size={27} aria-hidden="true" />
        ) : (
          <Heart size={30} strokeWidth={1} aria-hidden="true" />
        )}
      </span>
    </>
  );
}

function WishPrice({ item, id }: { item: WishSummary; id?: string }) {
  const { locale, t } = useLanguage();
  const price = wishPrice(item, locale);
  return (
    <p id={id} className={price ? "wish-card-price" : "wish-price-pending"}>
      {price
        ? price.bound
          ? t(price.bound, { amount: price.amount })
          : price.amount
        : t("Price pending")}
    </p>
  );
}

function WishSites({
  item,
  sites,
  details = false,
}: {
  item: WishSummary;
  sites: WishSite[];
  details?: boolean;
}) {
  const { t } = useLanguage();
  if (!item.links.length) return null;
  return (
    <div className={details ? "wish-detail-sites" : "wish-shop-list"}>
      {item.links.map((value, index) => {
        const shop = shopFor(value, sites);
        if (!shop) return null;
        return (
          <a
            key={value}
            href={shop.href}
            target="_blank"
            rel="noopener noreferrer"
            className={details ? "wish-site-link" : "wish-site-icon"}
            aria-label={t("Open {store} link {number}", {
              store: shop.name,
              number: index + 1,
            })}
            title={shop.name}
          >
            <span className="wish-shop">
              {shop.logo ? (
                <img
                  className="wish-shop-logo"
                  src={shop.logo}
                  alt=""
                  draggable={false}
                />
              ) : (
                <span aria-hidden="true">
                  {Array.from(shop.name)[0]?.toUpperCase()}
                </span>
              )}
            </span>
            {details && (
              <>
                <span>{shop.name}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </>
            )}
          </a>
        );
      })}
    </div>
  );
}

function WishDetail({
  item,
  detail,
  detailError,
  onRetry,
  sites,
  onClose,
  onEdit,
  onDelete,
  onToggle,
}: {
  item: WishSummary;
  detail?: Wish;
  detailError: boolean;
  onRetry: () => void;
  sites: WishSite[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
}) {
  const { t } = useLanguage();
  return (
    <Modal
      title={item.title}
      onClose={onClose}
      wide
      className="wish-detail-modal"
    >
      <div className="manual-form wish-detail">
        <div className="wish-detail-grid">
          {item.image_url && (
            <div className="card-cover wish-cover">
              <div className="cover-open">
                <WishCover url={item.image_url} />
              </div>
            </div>
          )}
          <div className="wish-detail-info">
            <WishPrice item={item} />
            {!!item.categories.length && (
              <div className="item-tags">
                {item.categories.map((category) => (
                  <span key={category} className="tag-chip">
                    {category}
                  </span>
                ))}
              </div>
            )}
            {!!item.links.length && (
              <section>
                <h3>{t("Where to buy")}</h3>
                <WishSites item={item} sites={sites} details />
              </section>
            )}
          </div>
        </div>
        {detail?.notes && (
          <section className="wish-detail-notes">
            <h3>{t("Wish notes")}</h3>
            <p>{detail.notes}</p>
          </section>
        )}
        {!detail &&
          (detailError ? (
            <button type="button" className="button" onClick={onRetry}>
              {t("Retry opening details")}
            </button>
          ) : (
            <p className="wish-detail-status" role="status">
              {t("Loading wish details")}
            </p>
          ))}
        <div className="modal-actions wish-detail-actions">
          <button type="button" className="text-button" onClick={onDelete}>
            <Trash2 size={15} /> {t("Delete")}
          </button>
          <div className="page-actions">
            <button
              type="button"
              className="button"
              onClick={onToggle}
              disabled={!detail}
            >
              {item.acquired_at ? <RotateCcw size={15} /> : <Check size={15} />}
              {t(item.acquired_at ? "Back to wanted" : "Mark acquired")}
            </button>
            <button
              type="button"
              className="button primary"
              onClick={onEdit}
              disabled={!detail}
            >
              <Pencil size={15} /> {t("Edit wish")}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function WishlistPanel({
  demo,
  mutate,
  searchRef,
  addRef,
}: {
  demo: boolean;
  mutate: WorkspaceRuntime["mutate"];
  searchRef: Ref<HTMLInputElement>;
  addRef: Ref<HTMLButtonElement>;
}) {
  const { t, locale } = useLanguage();
  const runtime = useWorkspaceRuntime();
  const filterKey = demo
    ? "demo-wishlist-category-filter"
    : "wishlist-category-filter";
  const [settings, setSettings] = useState(readViewSettings);
  const [localItems, setLocalItems] = useState<Wish[]>();
  const [result, setResult] = useState<Wishlist>();
  const [facets, setFacets] = useState<string[]>([]);
  const [sites, setSites] = useState<WishSite[] | null>([]);
  const facetsLoaded = useRef(false);
  const sitesLoaded = useRef(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Wish | "new">();
  const [preview, setPreview] = useState<WishSummary>();
  const [detail, setDetail] = useState<Wish>();
  const [detailError, setDetailError] = useState(false);
  const [detailRevision, setDetailRevision] = useState(0);
  const [sitesOpen, setSitesOpen] = useState(false);
  const [deleting, setDeleting] = useState<WishSummary>();
  const [working, setWorking] = useState(false);
  const [dropTarget, setDropTarget] = useState<string>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [requestedQuery, setRequestedQuery] = useState("");
  const [selected, setSelected] = useState(() => readCategoryFilter(filterKey));
  const [status, setStatus] = useState<WishStatus>("Wanted");
  const [page, setPage] = useState(1);
  const requestImages = settings.view !== "list";
  const photosOnly = settings.view === "photos";
  const cleanQuery = query.trim();
  const keyFor = (value: string) => value.toLocaleLowerCase("es");

  useEffect(() => {
    if (demo) return;
    const timer = setTimeout(() => setRequestedQuery(cleanQuery), 250);
    return () => clearTimeout(timer);
  }, [demo, cleanQuery]);

  useEffect(() => {
    if (!demo) return;
    try {
      const items = loadDemoWishes();
      const saved = readPreference(demoSitesKey);
      setSites(saved ? JSON.parse(saved) : []);
      setLocalItems(items);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, [demo, revision]);

  useEffect(() => {
    if (demo || cleanQuery !== requestedQuery) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    void runtime
      .mutate<Wishlist>("list_wishlist", {
        page,
        sort: settings.sort,
        status,
        query: requestedQuery,
        categories: selected,
        images: requestImages,
        photosOnly,
        facets: !facetsLoaded.current,
        sites: !sitesLoaded.current,
      })
      .then((loaded) => {
        if (!active) return;
        setResult(loaded);
        if (loaded.categories !== undefined) {
          facetsLoaded.current = true;
          setFacets(loaded.categories);
        }
        if (loaded.sites !== undefined) {
          sitesLoaded.current = true;
          setSites(loaded.sites);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    demo,
    runtime,
    revision,
    page,
    settings.sort,
    status,
    cleanQuery,
    requestedQuery,
    selected,
    requestImages,
    photosOnly,
  ]);

  const detailId = preview?.id;
  const previewImage = preview?.image_url;
  useEffect(() => {
    if (demo || !detailId) return;
    let active = true;
    void runtime
      .mutate<Wish>("read_wish", { id: detailId, images: !previewImage })
      .then((item) => {
        if (active)
          setDetail({
            ...item,
            image_url: item.image_url ?? previewImage ?? null,
          });
      })
      .catch(() => {
        if (active) setDetailError(true);
      });
    return () => {
      active = false;
    };
  }, [demo, runtime, detailId, detailRevision]);

  const categories = demo
    ? [
        ...new Map(
          (localItems ?? [])
            .flatMap((item) => item.categories)
            .map((value) => [keyFor(value), value]),
        ).values(),
      ].sort((a, b) => a.localeCompare(b, locale))
    : facets;
  const activeCategories = selected.map(
    (value) =>
      categories.find((name) => keyFor(name) === keyFor(value)) ?? value,
  );
  const demoMatches =
    demo && localItems
      ? selectWishes(
          photosOnly ? localItems.filter((item) => item.image_url) : localItems,
          {
            sort: settings.sort,
            status,
            query,
            categories: selected,
          },
        )
      : [];
  const total = demo ? demoMatches.length : (result?.total ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / wishPageSize));
  const currentPage = demo ? Math.min(page, pageCount) : (result?.page ?? 1);
  const visible: WishSummary[] = demo
    ? demoMatches.slice(
        (currentPage - 1) * wishPageSize,
        currentPage * wishPageSize,
      )
    : (result?.items ?? []);
  const available = demo ? !!localItems : result?.available;
  const initialLoading = demo ? !localItems : !result;
  const blocked =
    working || (!demo && (loading || cleanQuery !== requestedQuery));
  const canDrag = settings.sort === "manual" && visible.length > 1 && !blocked;

  function changeSettings(update: Partial<ViewSettings>) {
    const next = { ...settings, ...update };
    if (
      (update.sort && update.sort !== settings.sort) ||
      (update.view && (update.view === "photos") !== photosOnly)
    )
      setPage(1);
    setDropTarget(undefined);
    setSettings(next);
    try {
      writePreference("wishlist-view-v1", JSON.stringify(next));
    } catch {
      /* Optional preference. */
    }
  }

  function selectCategories(next: string[]) {
    setPage(1);
    setSelected(next.slice(0, 200));
    try {
      writePreference(filterKey, JSON.stringify(next.slice(0, 200)));
    } catch {
      /* Optional preference. */
    }
  }

  function updateQuery(text: string) {
    setQuery(text.slice(0, 160));
    setPage(1);
  }

  function goToPage(next: number) {
    setPage(next);
    window.scrollTo(0, 0);
  }

  function saveDemo(next: Wish[]) {
    const sorted = ordered(next);
    writePreference(demoKey, JSON.stringify(sorted));
    setLocalItems(sorted);
  }

  function openWish(item: WishSummary) {
    setDetailError(false);
    setDetail(
      demo ? localItems?.find((entry) => entry.id === item.id) : undefined,
    );
    setPreview(item);
  }

  function closeWish() {
    setPreview(undefined);
    setDetail(undefined);
  }

  function refresh(updateFacets = false) {
    if (updateFacets) facetsLoaded.current = false;
    setRevision((value) => value + 1);
  }

  async function saveSite(site: WishSite) {
    const previous = (sites ?? []).find(
      (entry) => entry.domain === site.domain,
    );
    const saved = demo
      ? {
          ...site,
          logo_data:
            site.logo_data === undefined ? previous?.logo_data : site.logo_data,
        }
      : await mutate<WishSite>("save_wishlist_site", { site });
    const next = [
      ...(sites ?? []).filter((entry) => entry.domain !== saved.domain),
      saved,
    ].sort((a, b) => a.name.localeCompare(b.name, locale));
    if (demo) writePreference(demoSitesKey, JSON.stringify(next));
    setSites(next);
  }

  async function deleteSite(domain: string) {
    if (!demo) await mutate("delete_wishlist_site", { domain });
    const next = (sites ?? []).filter((site) => site.domain !== domain);
    if (demo) writePreference(demoSitesKey, JSON.stringify(next));
    setSites(next);
  }

  async function save(id: string, draft: WishInput, image?: string | null) {
    const previous = editor === "new" ? undefined : editor;
    const item = {
      ...draft,
      categories: draft.categories.map(
        (name) =>
          categories.find((known) => keyFor(known) === keyFor(name)) ?? name,
      ),
    };
    const saved: Wish = demo
      ? {
          ...item,
          id,
          position: previous?.position ?? -1,
          acquired_at: previous?.acquired_at ?? null,
          created_at: previous?.created_at ?? new Date().toISOString(),
          image_url:
            image === undefined ? (previous?.image_url ?? null) : image,
        }
      : await mutate<Wish>(previous ? "update_wish" : "create_wish", {
          id,
          item,
          image,
        });
    if (demo)
      saveDemo(
        previous
          ? (localItems ?? []).map((entry) => (entry.id === id ? saved : entry))
          : [saved, ...(localItems ?? []).filter((entry) => entry.id !== id)],
      );
    else refresh(true);
    if (preview?.id === id) {
      setPreview(saved);
      setDetail(saved);
    }
    if (!previous) {
      setStatus("Wanted");
      setPage(1);
    }
    setError("");
    setEditor(undefined);
  }

  async function update(item: WishSummary, remove = false) {
    if (working) return;
    setWorking(true);
    setError("");
    try {
      if (remove) {
        if (demo)
          saveDemo((localItems ?? []).filter((entry) => entry.id !== item.id));
        else {
          await mutate("delete_wish", { id: item.id });
          refresh(true);
        }
        setDeleting(undefined);
        closeWish();
      } else {
        const acquired = !item.acquired_at;
        if (demo)
          saveDemo(
            (localItems ?? []).map((entry) =>
              entry.id === item.id
                ? {
                    ...entry,
                    acquired_at: acquired ? new Date().toISOString() : null,
                  }
                : entry,
            ),
          );
        else {
          await mutate("acquire_wish", {
            id: item.id,
            acquired,
            minimal: true,
          });
          refresh();
        }
        if (preview?.id === item.id) closeWish();
      }
    } catch {
      setError(
        remove
          ? "Could not delete the wish. Try again."
          : "Could not save the wish. Try again.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function reorder(from: string, to: string) {
    if (!canDrag || from === to) return;
    const next = moveItems(visible, visible, from, to);
    if (next === visible) return;
    setWorking(true);
    setError("");
    try {
      if (demo && localItems) {
        const wanted = new Set(visible.map((item) => item.id));
        saveDemo(
          moveItems(
            localItems,
            demoMatches.filter((item) => wanted.has(item.id)),
            from,
            to,
          ),
        );
      } else {
        setResult((current) =>
          current?.items === visible ? { ...current, items: next } : current,
        );
        await mutate("reorder_wishes", { ids: next.map((item) => item.id) });
      }
    } catch {
      if (!demo)
        setResult((current) =>
          current?.items === next ? { ...current, items: visible } : current,
        );
      setError("Could not save the wish order. Try again.");
    } finally {
      setWorking(false);
      setDropTarget(undefined);
    }
  }

  function dragProps(item: WishSummary) {
    return {
      draggable: canDrag,
      "data-drop-target": (canDrag && dropTarget === item.id) || undefined,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.setData(dragType, item.id);
        event.dataTransfer.effectAllowed = "move";
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!canDrag || !event.dataTransfer.types.includes(dragType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropTarget(item.id);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setDropTarget((current) =>
            current === item.id ? undefined : current,
          );
      },
      onDragEnd: () => setDropTarget(undefined),
      onDrop: (event: DragEvent<HTMLElement>) => {
        const from = event.dataTransfer.getData(dragType);
        if (!from) return;
        event.preventDefault();
        setDropTarget(undefined);
        void reorder(from, item.id);
      },
    };
  }

  return (
    <>
      <div className="page-heading">
        <h1>
          {t("Wishlist")}
          {available && <span className="heading-count">{total}</span>}
        </h1>
        {available && (
          <div className="page-actions">
            <button
              className="button wish-sites-action"
              type="button"
              aria-label={t("Shopping sites")}
              disabled={working}
              onClick={() => setSitesOpen(true)}
            >
              <Store size={16} />
              <span>{t("Shopping sites")}</span>
            </button>
            <button
              ref={addRef}
              className="button primary add-button"
              disabled={working}
              onClick={() => setEditor("new")}
              aria-keyshortcuts="N"
            >
              <Plus size={17} /> {t("Add wish")} <kbd aria-hidden="true">N</kbd>
            </button>
          </div>
        )}
      </div>
      {initialLoading && (
        <div className="empty-state" aria-live="polite">
          {loadError ? (
            <>
              <h2>{t("Could not load the wishlist.")}</h2>
              <button className="button" onClick={() => refresh(true)}>
                {t("Try again")}
              </button>
            </>
          ) : (
            <>
              <LoaderCircle className="spin empty-icon" size={24} />
              <p>{t("Loading wishlist")}</p>
            </>
          )}
        </div>
      )}
      {available === false && !initialLoading && (
        <div className="empty-state">
          <Heart size={28} className="empty-icon" />
          <h2>{t("Wishlist setup required")}</h2>
          <p>
            {t(
              "Apply the wishlist migration in Supabase, then reload this section.",
            )}
          </p>
          <button className="button" onClick={() => refresh(true)}>
            {t("Try again")}
          </button>
        </div>
      )}
      {available && (
        <>
          <div className="filter-bar wish-filter-bar">
            <FilterSearch
              inputRef={searchRef}
              label={t("Search wishlist")}
              placeholder={t("Search")}
              value={query}
              onChange={updateQuery}
            />
            <div className="wish-filter-options">
              {(categories.length > 0 || selected.length > 0) && (
                <CompactSelect
                  multiple
                  label={t("Filter by categories")}
                  allLabel={t("All categories")}
                  triggerLabel={
                    activeCategories.length === 0 ? t("Categories") : undefined
                  }
                  countLabel={(count) => t("{count} categories", { count })}
                  value={activeCategories}
                  onValueChange={selectCategories}
                  icon={<Tag size={15} />}
                  className="wish-category-select"
                  options={[
                    ...new Set([...categories, ...activeCategories]),
                  ].map((value) => ({ value, label: value }))}
                />
              )}
              <div
                className="overview-switch"
                role="group"
                aria-label={t("Wish status")}
              >
                {wishStatuses.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={status === value}
                    onClick={() => {
                      setStatus(value);
                      setPage(1);
                    }}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            </div>
            <div className="wish-display-options">
              <CompactSelect
                label={t("Sort wishes")}
                className="wish-sort-select"
                icon={<ListFilter size={15} />}
                value={settings.sort}
                triggerLabel={t(
                  settings.sort === "price-asc"
                    ? "Lowest price"
                    : settings.sort === "price-desc"
                      ? "Highest price"
                      : sortLabels[settings.sort],
                )}
                onValueChange={(value) =>
                  changeSettings({ sort: value as WishSort })
                }
                options={wishSorts.map((value) => ({
                  value,
                  label: t(sortLabels[value]),
                }))}
              />
              {settings.view !== "list" && (
                <div
                  className="overview-switch wish-column-switch"
                  role="group"
                  aria-label={t("Cards per row")}
                >
                  {columns.map((value, index) => (
                    <Fragment key={value}>
                      {index > 0 && <span aria-hidden="true">/</span>}
                      <button
                        type="button"
                        aria-pressed={settings.columns === value}
                        aria-label={t("{count} per row", { count: value })}
                        data-tooltip={t("{count} per row", { count: value })}
                        onClick={() => changeSettings({ columns: value })}
                      >
                        {value}
                      </button>
                    </Fragment>
                  ))}
                </div>
              )}
              <div
                className="view-switch"
                role="group"
                aria-label={t("Wishlist view")}
              >
                {views.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    className={settings.view === value ? "active" : ""}
                    aria-pressed={settings.view === value}
                    aria-label={t(label)}
                    data-tooltip={t(label)}
                    onClick={() => changeSettings({ view: value })}
                  >
                    <Icon size={16} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          {loadError && (
            <p className="wish-error" role="alert">
              {t("Could not load the wishlist.")}{" "}
              <button
                type="button"
                className="text-button"
                onClick={() => refresh(true)}
              >
                {t("Try again")}
              </button>
            </p>
          )}
          {error && !deleting && (
            <p className="wish-error" role="alert">
              {t(error)}
            </p>
          )}
          {!!visible.length ? (
            settings.view === "list" ? (
              <div className="wish-list" aria-busy={blocked}>
                {visible.map((item) => (
                  <div
                    key={item.id}
                    className="wish-list-row"
                    {...dragProps(item)}
                  >
                    <button
                      type="button"
                      className="wish-card-title"
                      disabled={blocked}
                      onClick={() => openWish(item)}
                    >
                      {item.title}
                    </button>
                    <WishPrice item={item} />
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={
                  "media-grid wish-grid " +
                  (settings.view === "photos" ? "wish-photo-grid" : "")
                }
                data-columns={settings.columns}
                aria-busy={blocked}
              >
                {visible.map((item) => {
                  const label = t("View {title}", { title: item.title });
                  const toggle = t(
                    item.acquired_at
                      ? "Move {title} back to wanted"
                      : "Mark {title} as acquired",
                    { title: item.title },
                  );
                  return (
                    <article
                      className="media-card wish-card"
                      key={item.id}
                      {...dragProps(item)}
                      onClick={(event) => {
                        if (
                          !blocked &&
                          event.target instanceof Element &&
                          !event.target.closest("button,a")
                        )
                          openWish(item);
                      }}
                    >
                      <div className="card-cover wish-cover">
                        <button
                          type="button"
                          className="cover-open"
                          aria-label={label}
                          aria-describedby={
                            photosOnly
                              ? "wish-photo-price-" + item.id
                              : undefined
                          }
                          disabled={blocked}
                          onClick={() => openWish(item)}
                        >
                          <WishCover url={item.image_url} />
                        </button>
                        {settings.view === "photos" && (
                          <div className="wish-photo-caption">
                            <strong aria-hidden="true">{item.title}</strong>
                            <WishPrice
                              item={item}
                              id={"wish-photo-price-" + item.id}
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          className={
                            item.acquired_at
                              ? "check-button checked"
                              : "check-button"
                          }
                          aria-label={toggle}
                          data-tooltip={t(
                            item.acquired_at
                              ? "Back to wanted"
                              : "Mark acquired",
                          )}
                          disabled={blocked}
                          onClick={() => void update(item)}
                        >
                          {item.acquired_at ? (
                            <RotateCcw size={15} />
                          ) : (
                            <Check size={15} />
                          )}
                        </button>
                        {canDrag && (
                          <span className="cover-drag" aria-hidden="true">
                            <GripVertical size={15} />
                          </span>
                        )}
                      </div>
                      {settings.view === "cards" && (
                        <div className="wish-card-body">
                          <h2>
                            <button
                              type="button"
                              className="wish-card-title"
                              disabled={blocked}
                              onClick={() => openWish(item)}
                            >
                              {item.title}
                            </button>
                          </h2>
                          <WishPrice item={item} />
                          {item.categories.length > 0 && (
                            <div className="wish-category-line">
                              <ItemTags
                                tags={item.categories.slice(0, 2)}
                                selected={activeCategories}
                                onSelect={(name) =>
                                  selectCategories(
                                    selected.some(
                                      (entry) => keyFor(name) === keyFor(entry),
                                    )
                                      ? selected.filter(
                                          (entry) =>
                                            keyFor(entry) !== keyFor(name),
                                        )
                                      : [...selected, name],
                                  )
                                }
                              />
                              {item.categories.length > 2 && (
                                <span
                                  className="tag-chip wish-more-categories"
                                  title={item.categories.slice(2).join(", ")}
                                  aria-label={t("{count} more categories", {
                                    count: item.categories.length - 2,
                                  })}
                                >
                                  +{item.categories.length - 2}
                                </span>
                              )}
                            </div>
                          )}
                          <WishSites item={item} sites={sites ?? []} />
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )
          ) : (
            <div className="empty-state">
              {blocked ? (
                <LoaderCircle className="spin empty-icon" size={24} />
              ) : (
                <Heart size={32} className="empty-icon" />
              )}
              <h2>
                {t(
                  blocked
                    ? "Loading wishlist"
                    : photosOnly
                      ? "No photos to show"
                      : query || selected.length || status !== "Wanted"
                        ? "No matching wishes"
                        : "Your wishlist is empty",
                )}
              </h2>
              {!blocked && (query || selected.length > 0) && (
                <button
                  className="button"
                  onClick={() => {
                    updateQuery("");
                    selectCategories([]);
                  }}
                >
                  {t("Clear filters")}
                </button>
              )}
            </div>
          )}
          {pageCount > 1 && (
            <nav className="wish-pagination" aria-label={t("Wishlist pages")}>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Previous page")}
                disabled={blocked || currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <span aria-live="polite">
                {t("Page {page} of {total}", {
                  page: currentPage,
                  total: pageCount,
                })}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Next page")}
                disabled={blocked || currentPage >= pageCount}
                onClick={() => goToPage(currentPage + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </nav>
          )}
        </>
      )}
      {preview && !editor && !deleting && (
        <WishDetail
          item={detail ?? preview}
          detail={detail}
          detailError={detailError}
          sites={sites ?? []}
          onClose={closeWish}
          onRetry={() => {
            setDetailError(false);
            setDetailRevision((value) => value + 1);
          }}
          onEdit={() => {
            if (detail) setEditor(detail);
          }}
          onToggle={() => void update(detail ?? preview)}
          onDelete={() => {
            setError("");
            setDeleting(detail ?? preview);
          }}
        />
      )}
      {editor && (
        <WishlistDialog
          item={editor === "new" ? undefined : editor}
          categories={categories}
          onClose={() => setEditor(undefined)}
          onSave={save}
        />
      )}
      {sitesOpen && (
        <WishlistSiteDialog
          sites={sites ?? []}
          available={sites !== null}
          onClose={() => setSitesOpen(false)}
          onSave={saveSite}
          onDelete={deleteSite}
        />
      )}
      {deleting && (
        <Modal
          title={t("Delete wish?")}
          onClose={() => !working && setDeleting(undefined)}
        >
          <div className="manual-form">
            <p>{deleting.title}</p>
            {error && (
              <p className="wish-error" role="alert">
                {t(error)}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="button"
                disabled={working}
                onClick={() => setDeleting(undefined)}
              >
                {t("Cancel")}
              </button>
              <button
                className="button danger"
                disabled={working}
                onClick={() => void update(deleting, true)}
              >
                {t("Delete")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
