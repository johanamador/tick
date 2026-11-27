import { z } from "zod";
import type { Locale } from "./i18n";

export const wishCurrencies = ["PEN", "USD", "EUR"] as const;
export const wishImageLimit = 96 * 1024;
export const wishLogoLimit = 24 * 1024;
export const wishLinkLimit = 8;
export const wishPriceLimit = 2_000_000_000;
export const wishCategoryLimit = 8;
export const wishCategoryLength = 48;
export const wishPageSize = 24;
export const wishSorts = [
  "manual",
  "price-asc",
  "price-desc",
  "newest",
  "title",
] as const;
export const wishStatuses = ["Wanted", "Acquired", "All wishes"] as const;

export const wishPageInput = z.object({
  page: z.number().int().min(1).max(100_000).default(1),
  sort: z.enum(wishSorts).default("price-asc"),
  status: z.enum(wishStatuses).default("Wanted"),
  query: z.string().trim().max(160).default(""),
  categories: z
    .array(z.string().trim().min(1).max(wishCategoryLength))
    .max(200)
    .default([]),
  images: z.boolean().default(true),
  photosOnly: z.boolean().default(false),
  facets: z.boolean().default(true),
  sites: z.boolean().default(false),
});
export type WishSort = (typeof wishSorts)[number];
export type WishStatus = (typeof wishStatuses)[number];

function webpData(limit: number) {
  return z
    .string()
    .max("data:image/webp;base64,".length + Math.ceil(limit / 3) * 4)
    .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/);
}

export const wishImageInput = webpData(wishImageLimit);
export const wishLogoInput = webpData(wishLogoLimit);

export function shoppingUrl(value: string): URL | null {
  const url = URL.parse(value.trim());
  return url?.protocol === "https:" && !url.username && !url.password
    ? url
    : null;
}

const knownSites = [
  {
    name: "Amazon",
    primaryDomain: "amazon.com",
    file: "amazon.png",
    domain:
      /(?:^|\.)(?:amazon\.(?:com|ca|de|es|fr|it|nl|pl|se|be|in|sg|ae|sa|eg|co\.uk|co\.jp|com\.mx|com\.br|com\.au|com\.tr|com\.be|co\.za|ie)|amzn\.to|a\.co)$/,
  },
  {
    name: "Mercado Libre",
    primaryDomain: "mercadolibre.com.pe",
    file: "mercado-libre.png",
    domain:
      /(?:^|\.)(?:mercadolibre\.(?:com(?:\.(?:ar|mx|co|ve|pe|uy|ec|pa|cr|do|bo|gt|hn|ni|py|sv|br))?|cl|co)|mercadolivre\.com\.br|meli\.la)$/,
  },
  {
    name: "eBay",
    primaryDomain: "ebay.com",
    file: "ebay.jpg",
    domain:
      /(?:^|\.)(?:ebay\.(?:com|co\.uk|com\.au|ca|de|es|fr|it|nl|at|ch|ie|pl|be|us)|ebay\.to)$/,
  },
  {
    name: "Juntoz",
    primaryDomain: "juntoz.com",
    file: "juntoz.png",
    domain: /(?:^|\.)juntoz\.com$/,
  },
  {
    name: "Facebook",
    primaryDomain: "facebook.com",
    file: "facebook.png",
    domain: /(?:^|\.)(?:facebook\.com|fb\.com|fb\.me|fb\.watch)$/,
  },
  {
    name: "Temu",
    primaryDomain: "temu.com",
    file: "temu.png",
    domain: /(?:^|\.)temu\.com$/,
  },
  {
    name: "AliExpress",
    primaryDomain: "aliexpress.com",
    file: "aliexpress.jpg",
    domain: /(?:^|\.)aliexpress\.(?:com|us|ru)$/,
  },
];

export const defaultWishSites: WishSite[] = knownSites.map(
  ({ primaryDomain: domain, name }) => ({ domain, name }),
);

function siteDomain(value: string) {
  const input = value.trim();
  const domain = shoppingUrl(input.includes("://") ? input : "https://" + input)
    ?.hostname.replace(/^www\./, "")
    .replace(/\.$/, "");
  return domain &&
    domain.length <= 253 &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
      domain,
    )
    ? domain
    : null;
}

export const wishSiteDomain = z
  .string()
  .trim()
  .max(1600)
  .refine((value) => siteDomain(value) !== null)
  .transform((value) => siteDomain(value)!);

export const wishSiteInput = z.object({
  name: z.string().trim().min(1).max(60),
  logo_data: wishLogoInput.nullable().optional(),
  domain: wishSiteDomain,
});

export type WishSite = z.infer<typeof wishSiteInput>;

export function shopFor(value: string, sites: WishSite[] = []) {
  const url = shoppingUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, "").replace(/\.$/, "");
  const known = knownSites.find((site) => site.domain.test(host));
  const matchingDomain = sites.reduce<WishSite | undefined>(
    (best, site) =>
      (host === site.domain || host.endsWith("." + site.domain)) &&
      (!best || site.domain.length > best.domain.length)
        ? site
        : best,
    undefined,
  );
  const registered =
    matchingDomain ?? sites.find((site) => site.domain === known?.primaryDomain);
  return {
    name: registered?.name ?? known?.name ?? host,
    logo: registered?.logo_data ?? (known ? "/wishlist/" + known.file : null),
    href: url.href,
  };
}

export const wishInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    category: z.string().trim().max(wishCategoryLength).optional(),
    categories: z
      .array(z.string().trim().min(1).max(wishCategoryLength))
      .max(wishCategoryLimit)
      .optional(),
    notes: z.string().trim().max(2000),
    currency: z.enum(wishCurrencies),
    price_min_cents: z.number().int().min(0).max(wishPriceLimit).nullable(),
    price_max_cents: z.number().int().min(0).max(wishPriceLimit).nullable(),
    links: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(1600)
          .refine((value) => shoppingUrl(value) !== null)
          .transform((value) => shoppingUrl(value)!.href)
          .pipe(z.string().max(1600)),
      )
      .max(wishLinkLimit)
      .transform((links) => [...new Set(links)]),
  })
  .refine(
    ({ price_min_cents: min, price_max_cents: max }) =>
      min === null || max === null || min <= max,
    { path: ["price_max_cents"], message: "The maximum is below the minimum." },
  )
  .transform(({ category, categories, ...item }) => ({
    ...item,
    categories: [
      ...new Map(
        (categories ?? (category ? [category] : [])).map((name) => [
          name.toLocaleLowerCase("es"),
          name,
        ]),
      ).values(),
    ],
  }));

export type WishInput = z.infer<typeof wishInput>;
export type Wish = WishInput & {
  id: string;
  image_url: string | null;
  position: number;
  acquired_at: string | null;
  created_at: string;
};
export type Wishlist = {
  items: WishSummary[];
  page: number;
  total: number;
  available: boolean;
  categories?: string[];
  sites?: WishSite[] | null;
};
export type WishSummary = Omit<Wish, "notes">;

export function selectWishes(
  items: Wish[],
  filters: Pick<
    z.infer<typeof wishPageInput>,
    "sort" | "status" | "query" | "categories"
  >,
) {
  const key = (text: string) => text.toLocaleLowerCase("es");
  const query = key(filters.query.trim());
  const categories = new Set(filters.categories.map(key));
  const price = (wish: Wish) => wish.price_min_cents ?? wish.price_max_cents;
  const currencyOrder = (wish: Wish) =>
    price(wish) === null
      ? wishCurrencies.length
      : wishCurrencies.indexOf(wish.currency);
  return items
    .filter(
      (wish) =>
        (filters.status === "All wishes" ||
          (filters.status === "Acquired"
            ? wish.acquired_at
            : !wish.acquired_at)) &&
        (!categories.size ||
          wish.categories.some((name) => categories.has(key(name)))) &&
        (!query ||
          key([wish.title, ...wish.categories, wish.notes].join(" ")).includes(
            query,
          )),
    )
    .sort((a, b) => {
      if (filters.sort === "title")
        return a.title.localeCompare(b.title, "es") || a.position - b.position;
      if (filters.sort === "newest")
        return (
          b.created_at.localeCompare(a.created_at) || a.position - b.position
        );
      if (filters.sort === "price-asc" || filters.sort === "price-desc") {
        const priceOrder = (price(a) ?? 0) - (price(b) ?? 0);
        return (
          currencyOrder(a) - currencyOrder(b) ||
          (filters.sort === "price-asc" ? priceOrder : -priceOrder) ||
          a.position - b.position
        );
      }
      return a.position - b.position;
    });
}

export function priceInCents(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return NaN;
  const [whole, fraction = ""] = text.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function wishPrice(
  item: Pick<WishInput, "price_min_cents" | "price_max_cents" | "currency">,
  locale: Locale,
) {
  const min = item.price_min_cents;
  const max = item.price_max_cents;
  if (min === null && max === null) return null;
  const format = new Intl.NumberFormat(locale === "es" ? "es-PE" : "en-US", {
    style: "currency",
    currency: item.currency,
    minimumFractionDigits: (min ?? 0) % 100 || (max ?? 0) % 100 ? 2 : 0,
  });
  if (min === null)
    return { bound: "Up to {amount}", amount: format.format(max! / 100) };
  if (max === null)
    return { bound: "From {amount}", amount: format.format(min / 100) };
  return {
    bound: null,
    amount:
      min === max
        ? format.format(min / 100)
        : format.formatRange(min / 100, max / 100),
  };
}
