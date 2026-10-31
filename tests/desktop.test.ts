import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mockIPC, clearMocks } from "@tauri-apps/api/mocks";
import { native } from "../desktop/native";
import { catalogResults } from "../lib/catalog-results";
import { executeWorkspaceAction } from "../lib/workspace-actions";
import type { SupabaseClient } from "@supabase/supabase-js";

Object.defineProperty(globalThis, "window", {
  value: {},
  configurable: true,
  writable: true,
});
afterEach(() => clearMocks());

test("desktop session storage stays native and ignores unrelated auth keys", async () => {
  const calls: string[] = [];
  let saved: string | null = null;
  mockIPC((command, payload) => {
    calls.push(command);
    if (command === "write_session")
      saved = (payload as { value: string }).value;
    if (command === "read_session") return saved;
    if (command === "delete_session") saved = null;
  });
  await native.session.setItem("tick-desktop-session", "test-session");
  assert.equal(
    await native.session.getItem("tick-desktop-session"),
    "test-session",
  );
  await native.session.removeItem("tick-desktop-session-code-verifier");
  assert.equal(
    await native.session.getItem("tick-desktop-session"),
    "test-session",
  );
  assert.equal(await native.session.getItem("unrelated-key"), null);
  await native.session.removeItem("tick-desktop-session");
  assert.equal(await native.session.getItem("tick-desktop-session"), null);
  assert.deepEqual(calls, [
    "write_session",
    "read_session",
    "read_session",
    "delete_session",
    "read_session",
  ]);
});

test("shared workspace actions reject invalid content before touching the database", async () => {
  let touched = false;
  const client = {
    from() {
      touched = true;
      throw new Error("unexpected write");
    },
  } as unknown as SupabaseClient;
  await assert.rejects(() =>
    executeWorkspaceAction(client, "owner", {
      action: "create_item",
      item: { kind: "task", title: "" },
    }),
  );
  await assert.rejects(() =>
    executeWorkspaceAction(client, "owner", {
      action: "save_note",
      note: { title: "A note", content: "x".repeat(250001) },
    }),
  );
  await assert.rejects(() =>
    executeWorkspaceAction(client, "owner", { action: "unknown" }),
  );
  assert.equal(touched, false);
});

test("catalog responses produce the same media records for desktop and web", () => {
  assert.deepEqual(
    catalogResults("movie", "tmdb", {
      results: [
        {
          id: 42,
          title: "A film",
          original_title: "Original",
          release_date: "2026-10-31",
          poster_path: "/poster.jpg",
        },
      ],
    }),
    [
      {
        kind: "movie",
        title: "A film",
        subtitle: "Original",
        year: "2026",
        cover_url: "https://image.tmdb.org/t/p/w342/poster.jpg",
        source: "tmdb",
        external_id: "42",
      },
    ],
  );
  assert.equal(
    catalogResults("book", "openlibrary", {
      docs: [
        {
          key: "/works/1",
          title: "Book",
          author_name: ["Author"],
          first_publish_year: 2025,
          cover_i: 123,
        },
      ],
    })[0].subtitle,
    "Author",
  );
  assert.equal(
    catalogResults("game", "steam", {
      items: [{ id: 10, type: "app", name: "Game" }],
    })[0].external_id,
    "10",
  );
  assert.deepEqual(catalogResults("comic", "none", null), []);
});
