import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { executeWorkspaceAction } from "@/lib/workspace-actions";
import { catalogResults } from "@/lib/catalog-results";
import { tmdbBackdrop } from "@/lib/overview";
import type { WorkspaceRuntime } from "@/components/workspace-runtime";
import type { Profile, Workspace } from "@/lib/types";
import { native, type Connection } from "./native";

export function desktopClient(connection: Connection): SupabaseClient {
  return createClient(connection.url, connection.publishableKey, {
    auth: {
      storage: native.session,
      storageKey: "tick-desktop-session",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          signal: init?.signal ?? AbortSignal.timeout(15000),
        }),
    },
  });
}

export async function loadWorkspace(client: SupabaseClient): Promise<{
  initial: Workspace;
  profile: Profile;
  email: string;
}> {
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) throw new Error("Your session expired. Sign in again.");
  const results = await Promise.all([
    client.from("tick_items").select("*").order("position"),
    client.from("tick_notes").select("*").order("position"),
    client.from("tick_lists").select("*").order("position"),
    client
      .from("tick_profiles")
      .select("display_name,avatar_data")
      .eq("user_id", user.id)
      .maybeSingle(),
    client
      .from("tick_admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (results.some((result) => result.error))
    throw new Error(
      "Could not load your workspace. Check your connection and try again.",
    );
  if (!results[4].data)
    throw new Error("This account does not have access to this workspace.");
  return {
    initial: {
      items: results[0].data ?? [],
      notes: results[1].data ?? [],
      lists: results[2].data ?? [],
    } as Workspace,
    profile: results[3].data ?? {
      display_name: user.user_metadata?.display_name || "User",
      avatar_data: null,
    },
    email: user.email ?? "User",
  };
}

export function desktopRuntime(
  client: SupabaseClient,
  onSignOut: () => void,
): WorkspaceRuntime {
  return {
    async mutate<T>(action: string, payload: Record<string, unknown>) {
      const {
        data: { session },
      } = await client.auth.getSession();
      if (!session) throw new Error("Your session expired. Sign in again.");
      try {
        return (await executeWorkspaceAction(client, session.user.id, {
          action,
          ...payload,
        })) as T;
      } catch {
        throw new Error(
          "Could not save. Your changes are still here; try again.",
        );
      }
    },
    async search(kind, query, locale, signal) {
      signal?.throwIfAborted();
      const response = await native.search(kind, query, locale);
      signal?.throwIfAborted();
      return {
        results: catalogResults(kind, response.provider, response.data),
        notice: response.notice,
      };
    },
    async backdrop(kind, id) {
      return tmdbBackdrop(await native.backdrop(kind, id));
    },
    async signOut() {
      // Local logout also works when Supabase is temporarily unavailable.
      await client.auth.signOut({ scope: "local" });
      await native.session.removeItem("tick-desktop-session");
      onSignOut();
    },
    leaveDemo: onSignOut,
    download: (content, filename) => native.export(content, filename),
  };
}
