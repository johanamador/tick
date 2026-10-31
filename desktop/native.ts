import { invoke } from "@tauri-apps/api/core";

export type Connection = {
  url: string;
  publishableKey: string;
  username: string;
  loginEmail: string;
};
export type DesktopSettings = {
  connection: Connection | null;
  tmdbConfigured: boolean;
  comicVineConfigured: boolean;
};
export const native = {
  settings: () => invoke<DesktopSettings>("read_settings"),
  configure: (
    connection: Connection,
    tmdbToken: string | null,
    comicVineKey: string | null,
  ) =>
    invoke<DesktopSettings>("save_settings", {
      connection,
      tmdbToken,
      comicVineKey,
    }),
  session: {
    getItem: (key: string) =>
      key === "tick-desktop-session"
        ? invoke<string | null>("read_session")
        : Promise.resolve(null),
    setItem: (key: string, value: string) =>
      key === "tick-desktop-session"
        ? invoke<void>("write_session", { value })
        : Promise.resolve(),
    removeItem: (key: string) =>
      key === "tick-desktop-session"
        ? invoke<void>("delete_session")
        : Promise.resolve(),
  },
  search: (kind: string, query: string, locale: string) =>
    invoke<{ provider: string; data: unknown; notice?: string }>(
      "search_catalog",
      { kind, query, locale },
    ),
  backdrop: (kind: "movie" | "series", id: number) =>
    invoke<unknown>("catalog_backdrop", { kind, id }),
  export: (content: string, filename: string) =>
    invoke<void>("export_file", { content, filename }),
  open: (url: string) => invoke<void>("open_external", { url }),
};
