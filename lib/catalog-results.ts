import { steamResults } from "./games";
import type { Kind, MetadataResult } from "./types";

type CatalogResponse = {
  results?: {
    id: number;
    title?: string;
    name?: string;
    release_date?: string;
    first_air_date?: string;
    original_title?: string;
    original_name?: string;
    poster_path?: string;
    start_year?: string;
    publisher?: { name?: string };
    image?: { small_url?: string };
  }[];
  items?: Parameters<typeof steamResults>[0];
  status_code?: number;
  docs?: {
    key: string;
    title: string;
    first_publish_year?: number;
    author_name?: string[];
    cover_i?: number;
  }[];
};

export function catalogResults(
  kind: Kind,
  provider: string,
  data: unknown,
): MetadataResult[] {
  const value = (data ?? {}) as CatalogResponse;
  if (provider === "tmdb")
    return (value.results ?? []).slice(0, 12).map((item) => ({
      kind,
      title: String(item.title || item.name),
      year: String(item.release_date || item.first_air_date || "").slice(0, 4),
      subtitle: String(item.original_title || item.original_name || ""),
      cover_url: item.poster_path
        ? `https://image.tmdb.org/t/p/w342${item.poster_path}`
        : null,
      source: "tmdb",
      external_id: String(item.id),
    }));
  if (provider === "steam") return steamResults(value.items ?? []);
  if (provider === "comicvine") {
    if (value.status_code !== 1)
      throw new Error(
        "The catalog did not respond. Try again or add the title manually.",
      );
    return (value.results ?? []).slice(0, 12).map((item) => ({
      kind,
      title: item.name || "",
      year: item.start_year || "",
      subtitle: item.publisher?.name || "",
      cover_url: item.image?.small_url || null,
      source: "comicvine",
      external_id: String(item.id),
    }));
  }
  if (provider === "openlibrary")
    return (value.docs ?? []).slice(0, 12).map((item) => ({
      kind,
      title: item.title,
      year: String(item.first_publish_year || ""),
      subtitle: item.author_name?.slice(0, 2).join(", ") || "",
      cover_url: item.cover_i
        ? `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`
        : null,
      source: "openlibrary",
      external_id: item.key,
    }));
  return [];
}
