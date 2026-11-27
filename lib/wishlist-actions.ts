import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { reorderInput } from "./validation";
import {
  defaultWishSites,
  wishImageInput,
  wishImageLimit,
  wishInput,
  wishLogoLimit,
  wishPageInput,
  wishSiteDomain,
  wishSiteInput,
  type Wish,
  type WishSite,
  type Wishlist,
} from "./wishlist";

const table = "tick_wishlist";
const sitesTable = "tick_wishlist_sites";
const bucket = "tick-wishlist";
const fields =
  "id,title,categories,notes,currency,price_min_cents,price_max_cents,links,image_path,position,acquired_at,created_at";
const imageExpiry = 12 * 60 * 60;
type WishRow = Omit<Wish, "image_url" | "position"> & {
  image_path: string | null;
  position: number | null;
};
type WishPageRow = Omit<WishRow, "notes">;

async function listSites(
  client: SupabaseClient,
  userId: string,
): Promise<WishSite[] | null> {
  const sites: WishSite[] = [];
  const size = 100;
  for (let start = 0; ; start += size) {
    const { data, error } = await client
      .from(sitesTable)
      .select("domain,name,logo_data")
      .eq("user_id", userId)
      .order("domain")
      .range(start, start + size - 1);
    if (error?.code === "42P01" || error?.code === "PGRST205") return null;
    if (error) throw error;
    sites.push(...data);
    if (data.length < size) return sites;
  }
}

async function withImages<T extends WishPageRow>(
  client: SupabaseClient,
  rows: T[],
  includeImages = true,
) {
  const paths = includeImages
    ? rows.flatMap((row) => (row.image_path ? [row.image_path] : []))
    : [];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await client.storage
      .from(bucket)
      .createSignedUrls(paths, imageExpiry);
    for (const entry of data ?? []) {
      if (entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
    }
  }
  return rows.map(({ image_path, ...item }) => ({
    ...item,
    position: item.position ?? -1,
    image_url: image_path ? (urls.get(image_path) ?? null) : null,
  }));
}

async function listWishlist(
  client: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<Wishlist> {
  const params = wishPageInput.parse(body);
  const { data, error } = await client.rpc("tick_wishlist_page", {
    requested_page: params.page,
    sort_by: params.sort,
    status_filter: params.status,
    search_text: params.query,
    category_filter: params.categories,
    include_categories: params.facets,
    photos_only: params.photosOnly,
  });
  if (error?.code === "PGRST202" || error?.code === "42883")
    return { items: [], page: 1, total: 0, available: false };
  if (error) throw error;
  const page = data as {
    items: WishPageRow[];
    total: number;
    page: number;
    categories: string[] | null;
  };
  const [items, sites] = await Promise.all([
    withImages(client, page.items, params.images),
    params.sites ? listSites(client, userId) : undefined,
  ]);
  return {
    items,
    page: page.page,
    total: page.total,
    categories: page.categories ?? undefined,
    sites,
    available: true,
  };
}

function imageBytes(value: string, limit = wishImageLimit): ArrayBuffer {
  const base64 = value.slice("data:image/webp;base64,".length);
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  if (
    bytes.length < 12 ||
    bytes.length > limit ||
    String.fromCharCode(...bytes.slice(0, 4)) !== "RIFF" ||
    String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP"
  )
    throw new Error("Invalid wishlist image.");
  return bytes.buffer;
}

async function saveWish(
  client: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
) {
  const id = z.uuid().parse(body.id);
  const item = wishInput.parse(body.item);
  const image = wishImageInput.nullable().optional().parse(body.image);
  const create = body.action === "create_wish";
  let previousImage: string | null = null;
  if (!create && image !== undefined) {
    const { data, error } = await client
      .from(table)
      .select("image_path")
      .eq("id", id)
      .eq("user_id", userId)
      .single();
    if (error) throw error;
    previousImage = data.image_path;
  }

  const storage = client.storage.from(bucket);
  const newPath = image
    ? userId + "/" + id + "/" + crypto.randomUUID() + ".webp"
    : null;
  if (image && newPath) {
    const { error } = await storage.upload(newPath, imageBytes(image), {
      contentType: "image/webp",
    });
    if (error) throw error;
  }

  const fieldsToSave = { ...item, category: item.categories[0] ?? "" };
  const patch =
    image === undefined
      ? fieldsToSave
      : { ...fieldsToSave, image_path: newPath };
  const query = create
    ? client.from(table).insert({ ...patch, id, user_id: userId })
    : client.from(table).update(patch).eq("id", id).eq("user_id", userId);
  // Keep a concurrent replacement intact if the picture changed since we read it.
  if (!create && image !== undefined) {
    if (previousImage) query.eq("image_path", previousImage);
    else query.is("image_path", null);
  }
  const result = await query.select(fields).single();
  if (result.error) {
    // A transport error can happen after the database has committed the write.
    if (newPath && result.error.code) await storage.remove([newPath]);
    if (create && result.error.code === "23505") {
      const { data, error } = await client
        .from(table)
        .select(fields)
        .eq("id", id)
        .eq("user_id", userId)
        .single();
      if (!error) return (await withImages(client, [data as WishRow]))[0];
    }
    throw result.error;
  }
  if (previousImage) await storage.remove([previousImage]);
  return (await withImages(client, [result.data as WishRow]))[0];
}

export async function executeWishlistAction(
  client: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  switch (body.action) {
    case "list_wishlist":
      return listWishlist(client, userId, body);
    case "read_wish": {
      const id = z.uuid().parse(body.id);
      const images = z.boolean().default(true).parse(body.images);
      const { data, error } = await client
        .from(table)
        .select(fields)
        .eq("id", id)
        .eq("user_id", userId)
        .single();
      if (error) throw error;
      return (await withImages(client, [data as WishRow], images))[0];
    }
    case "save_wishlist_site": {
      const { logo_data, ...site } = wishSiteInput.parse(body.site);
      if (logo_data) imageBytes(logo_data, wishLogoLimit);
      const patch = logo_data === undefined ? site : { ...site, logo_data };
      const { data, error } = await client
        .from(sitesTable)
        .upsert({ ...patch, user_id: userId }, { onConflict: "user_id,domain" })
        .select("domain,name,logo_data")
        .single();
      if (error) throw error;
      return data;
    }
    case "delete_wishlist_site": {
      const domain = wishSiteDomain
        .refine((value) => !defaultWishSites.some((site) => site.domain === value))
        .parse(body.domain);
      const { error } = await client
        .from(sitesTable)
        .delete()
        .eq("user_id", userId)
        .eq("domain", domain);
      if (error) throw error;
      return null;
    }
    case "reorder_wishes": {
      const ids = reorderInput.parse(body.ids);
      const { error } = await client.rpc("tick_reorder_wishes", {
        ordered_ids: ids,
      });
      if (error) throw error;
      return null;
    }
    case "create_wish":
    case "update_wish":
      return saveWish(client, userId, body);
    case "acquire_wish": {
      const id = z.uuid().parse(body.id);
      const acquired = z.boolean().parse(body.acquired);
      const minimal = z.boolean().default(false).parse(body.minimal);
      const update = client
        .from(table)
        .update({ acquired_at: acquired ? new Date().toISOString() : null })
        .eq("id", id)
        .eq("user_id", userId);
      if (minimal) {
        const { data, error } = await update.select("id").single();
        if (error) throw error;
        return data;
      }
      const { data, error } = await update.select(fields).single();
      if (error) throw error;
      return (await withImages(client, [data as WishRow]))[0];
    }
    case "delete_wish": {
      const id = z.uuid().parse(body.id);
      const { data, error } = await client
        .from(table)
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .select("image_path")
        .maybeSingle();
      if (error) throw error;
      if (data?.image_path)
        await client.storage.from(bucket).remove([data.image_path]);
      return null;
    }
    default:
      throw new Error("Unknown action.");
  }
}
