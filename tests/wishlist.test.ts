import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { executeWishlistAction } from "../lib/wishlist-actions";
import {
  priceInCents,
  selectWishes,
  shopFor,
  wishInput,
  wishPrice,
  wishSiteInput,
  type Wish,
} from "../lib/wishlist";

const draft = {
  title: "An OLED monitor",
  category: "Technology",
  notes: "",
  currency: "PEN",
  price_min_cents: null,
  price_max_cents: null,
  links: [],
};

test("wishlist prices preserve cents and allow either bound or no price", () => {
  assert.equal(priceInCents("2400,50"), 240050);
  assert.equal(priceInCents("0.05"), 5);
  assert.equal(priceInCents(""), null);
  assert.ok(Number.isNaN(priceInCents("30.001")));
  assert.equal(wishPrice(wishInput.parse(draft), "es"), null);
  assert.equal(
    wishPrice(wishInput.parse({ ...draft, price_max_cents: 0 }), "es")?.bound,
    "Up to {amount}",
  );
  assert.equal(
    wishInput.safeParse({
      ...draft,
      price_min_cents: 3000,
      price_max_cents: 1000,
    }).success,
    false,
  );
});

test("wishlist preserves old categories and accepts zero or multiple edited categories", () => {
  assert.deepEqual(wishInput.parse(draft).categories, ["Technology"]);
  assert.deepEqual(
    wishInput.parse({ ...draft, categories: [] }).categories,
    [],
  );
  assert.deepEqual(
    wishInput.parse({
      ...draft,
      categories: ["Audio", " Collectibles ", "audio"],
    }).categories,
    ["audio", "Collectibles"],
  );
  assert.equal(
    wishInput.safeParse({ ...draft, categories: ["\t"] }).success,
    false,
  );
});

test("wishlist links are HTTPS and logos only match recognized store domains", () => {
  assert.deepEqual(
    wishInput.parse({
      ...draft,
      links: [
        "https://www.amazon.com/dp/item",
        " https://www.amazon.com/dp/item ",
      ],
    }).links,
    ["https://www.amazon.com/dp/item"],
  );
  for (const url of [
    "javascript:alert(1)",
    "http://example.org",
    "https://user:pass@example.org",
  ]) {
    assert.equal(
      wishInput.safeParse({ ...draft, links: [url] }).success,
      false,
    );
  }
  assert.equal(shopFor("https://a.co/example")?.name, "Amazon");
  assert.equal(
    shopFor("https://articulo.mercadolibre.com.pe/example")?.name,
    "Mercado Libre",
  );
  assert.equal(
    shopFor("https://www.amazon.com.example.net/example")?.logo,
    null,
  );
});

test("an older Supabase schema has a wishlist setup state", async () => {
  const client = {
    rpc: async () => ({ error: { code: "PGRST202" } }),
  } as unknown as SupabaseClient;
  assert.deepEqual(
    await executeWishlistAction(client, "owner-id", {
      action: "list_wishlist",
    }),
    { available: false, items: [], page: 1, total: 0 },
  );
});

test("price sorts use the available bound, preserve currency groups and put unknown prices last", () => {
  const make = (
    title: string,
    position: number,
    currency: Wish["currency"],
    min: number | null,
    max: number | null,
  ): Wish => ({
    ...wishInput.parse({
      ...draft,
      title,
      currency,
      price_min_cents: min,
      price_max_cents: max,
    }),
    id: title,
    position,
    created_at: "2026-11-27",
    acquired_at: null,
    image_url: null,
  });
  const items = [
    make("Unknown", 0, "PEN", null, null),
    make("USB", 1, "USD", 100, 200),
    make("Desk", 2, "PEN", 24000, 33000),
    make("Book", 3, "PEN", null, 1100),
  ];
  const filters = {
    status: "Wanted",
    query: "",
    categories: ["technology"],
  } as const;
  assert.deepEqual(
    selectWishes(items, {
      ...filters,
      categories: [...filters.categories],
      sort: "price-asc",
    }).map((item) => item.title),
    ["Book", "Desk", "USB", "Unknown"],
  );
  assert.deepEqual(
    selectWishes(items, {
      ...filters,
      categories: [...filters.categories],
      sort: "price-desc",
    }).map((item) => item.title),
    ["Desk", "Book", "USB", "Unknown"],
  );
});

test("compact wishlist pages skip signing even when records have images", async () => {
  const client = {
    rpc: async (_name: string, input: { requested_page: number }) => ({
      data: {
        page: input.requested_page,
        total: 25,
        categories: null,
        items: [{ id: "sample", image_path: "private.webp", position: null }],
      },
      error: null,
    }),
  } as unknown as SupabaseClient;
  const result = await executeWishlistAction(client, "owner-id", {
    action: "list_wishlist",
    page: 2,
    images: false,
  });
  assert.deepEqual(result, {
    items: [{ id: "sample", position: -1, image_url: null }],
    page: 2,
    total: 25,
    categories: undefined,
    sites: undefined,
    available: true,
  });
});

test("wishlist shop marks and custom names are matched at domain boundaries", () => {
  for (const [host, file] of [
    ["ebay.co.uk", "ebay.jpg"],
    ["juntoz.com", "juntoz.png"],
    ["articulo.mercadolibre.com.pe", "mercado-libre.png"],
    ["amazon.com", "amazon.png"],
    ["m.facebook.com", "facebook.png"],
    ["temu.com", "temu.png"],
    ["es.aliexpress.com", "aliexpress.jpg"],
  ]) {
    assert.equal(shopFor("https://" + host)?.logo, "/wishlist/" + file);
  }
  const site = wishSiteInput.parse({
    name: " Discos Lima ",
    domain: "https://WWW.DiscosLima.pe/catalogo",
  });
  assert.deepEqual(site, { name: "Discos Lima", domain: "discoslima.pe" });
  assert.equal(
    shopFor("https://tienda.discoslima.pe/item", [site])?.name,
    "Discos Lima",
  );
  assert.equal(
    shopFor("https://discoslima.pe.example.com/item", [site])?.name,
    "discoslima.pe.example.com",
  );
  const amazon = { name: "Mi Amazon", domain: "amazon.com" };
  const amazonUk = { name: "Amazon UK", domain: "amazon.co.uk" };
  assert.equal(shopFor("https://amzn.to/product", [amazon])?.name, amazon.name);
  assert.equal(
    shopFor("https://www.amazon.co.uk/product", [amazon, amazonUk])?.name,
    amazonUk.name,
  );
  assert.equal(
    wishSiteInput.safeParse({ name: "x", domain: "ftp://example.com" }).success,
    false,
  );
});
