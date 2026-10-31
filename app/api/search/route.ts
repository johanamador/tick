import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/supabase/server";
import { kindSchema } from "@/lib/validation";
import type { MetadataResult } from "@/lib/types";
import { catalogResults } from "@/lib/catalog-results";
export async function GET(request: Request) {
  if (!(await getAdmin()))
    return NextResponse.json({ error: "Sign in to search." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const locale = params.get("lang") === "es" ? "es" : "en";
  const query = (params.get("q") || "").trim().slice(0, 180);
  const parsed = kindSchema.safeParse(params.get("kind"));
  if (!parsed.success || query.length < 2)
    return NextResponse.json({ results: [] });
  const kind = parsed.data;
  const options = {
    signal: AbortSignal.timeout(9000),
    next: { revalidate: 86400 },
  };
  try {
    let results: MetadataResult[] = [];
    if (kind === "movie" || kind === "series") {
      if (!process.env.TMDB_READ_TOKEN)
        return NextResponse.json({
          results: [],
          notice:
            "Movie and TV search is not configured. You can add titles manually.",
        });
      const response = await fetch(
        `https://api.themoviedb.org/3/search/${kind === "movie" ? "movie" : "tv"}?query=${encodeURIComponent(query)}&language=${locale === "es" ? "es-ES" : "en-US"}&include_adult=false`,
        {
          ...options,
          headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}` },
        },
      );
      if (!response.ok) throw new Error("provider");
      const data = await response.json();
      results = catalogResults(kind, "tmdb", data);
    } else if (kind === "game") {
      const response = await fetch(
        `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=${locale === "es" ? "spanish" : "english"}&cc=US`,
        options,
      );
      if (!response.ok) throw new Error("provider");
      const data = await response.json();
      results = catalogResults(kind, "steam", data);
    } else if (kind === "book" || kind === "comic") {
      if (kind === "comic" && process.env.COMIC_VINE_API_KEY) {
        const response = await fetch(
          `https://comicvine.gamespot.com/api/search/?api_key=${encodeURIComponent(process.env.COMIC_VINE_API_KEY)}&format=json&resources=volume&limit=12&query=${encodeURIComponent(query)}&field_list=id,name,start_year,publisher,image`,
          options,
        );
        if (!response.ok) throw new Error("provider");
        const data = await response.json();
        results = catalogResults(kind, "comicvine", data);
      } else {
        const response = await fetch(
          `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=12&fields=key,title,author_name,first_publish_year,cover_i`,
          {
            ...options,
            headers: {
              "User-Agent": "Tick/0.1 (personal media checklist)",
            },
          },
        );
        if (!response.ok) throw new Error("provider");
        const data = await response.json();
        results = catalogResults(kind, "openlibrary", data);
      }
    }
    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "The catalog did not respond. Try again or add the title manually.",
      },
      { status: 502 },
    );
  }
}
