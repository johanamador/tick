"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { Kind, MetadataResult } from "@/lib/types";
import type { Locale } from "@/lib/i18n";

export type WorkspaceRuntime = {
  mutate<T>(action: string, payload: Record<string, unknown>): Promise<T>;
  search(
    kind: Kind,
    query: string,
    locale: Locale,
    signal?: AbortSignal,
  ): Promise<{
    results: MetadataResult[];
    notice?: string;
    error?: string;
  }>;
  backdrop(kind: "movie" | "series", id: number): Promise<string | null>;
  signOut(): Promise<void>;
  leaveDemo(): void;
  download(content: string, filename: string, type: string): Promise<void>;
  registerCloseGuard?(guard: () => Promise<boolean>): () => void;
  desktop?: boolean;
};

const webRuntime: WorkspaceRuntime = {
  async mutate<T>(action: string, payload: Record<string, unknown>) {
    const response = await fetch("/api/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save.");
    return result.data as T;
  },
  async search(kind, query, locale, signal) {
    const response = await fetch(
      `/api/search?kind=${kind}&q=${encodeURIComponent(query)}&lang=${locale}`,
      { signal },
    );
    return response.json();
  },
  async backdrop(kind, id) {
    const response = await fetch(`/api/backdrop?kind=${kind}&id=${id}`);
    return response.ok ? ((await response.json()).backdrop_url ?? null) : null;
  },
  async signOut() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Could not sign out. Try again.");
    window.location.assign("/login");
  },
  leaveDemo() {
    window.location.assign("/login");
  },
  async download(content, filename, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.replace(/[<>:"/\\|?*\x00-\x1F]/g, "-");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

const RuntimeContext = createContext<WorkspaceRuntime>(webRuntime);
export const useWorkspaceRuntime = () => useContext(RuntimeContext);
export function WorkspaceRuntimeProvider({
  runtime,
  children,
}: {
  runtime: WorkspaceRuntime;
  children: ReactNode;
}) {
  return (
    <RuntimeContext.Provider value={runtime}>
      {children}
    </RuntimeContext.Provider>
  );
}
