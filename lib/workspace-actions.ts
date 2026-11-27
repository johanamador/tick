import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { executeWishlistAction } from "./wishlist-actions";
import {
  itemInput,
  noteInput,
  reorderInput,
  listIconInput,
  profileInput,
} from "./validation";

export async function executeWorkspaceAction(
  client: SupabaseClient,
  userId: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  let data: unknown = null;
  switch (body.action) {
    case "list_wishlist":
    case "read_wish":
    case "save_wishlist_site":
    case "delete_wishlist_site":
    case "reorder_wishes":
    case "create_wish":
    case "update_wish":
    case "acquire_wish":
    case "delete_wish":
      return executeWishlistAction(client, userId, body);
    case "create_item": {
      const item = itemInput.parse(body.item);
      const { data: last } = await client
        .from("tick_items")
        .select("position")
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      const result = await client
        .from("tick_items")
        .insert({
          ...item,
          user_id: userId,
          position: (last?.position ?? -1) + 1,
        })
        .select()
        .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    case "update_item": {
      const id = z.uuid().parse(body.id);
      const item = itemInput.parse(body.item);
      const result = await client
        .from("tick_items")
        .update(item)
        .eq("id", id)
        .select()
        .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    case "complete_item": {
      const id = z.uuid().parse(body.id);
      const completed = z.boolean().parse(body.completed);
      const result = await client
        .from("tick_items")
        .update({ completed_at: completed ? new Date().toISOString() : null })
        .eq("id", id)
        .select()
        .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    case "delete_item": {
      const result = await client
        .from("tick_items")
        .delete()
        .eq("id", z.uuid().parse(body.id));
      if (result.error) throw result.error;
      break;
    }
    case "reorder": {
      const ids = reorderInput.parse(body.ids);
      const result = await client.rpc("tick_reorder", {
        ordered_ids: ids,
      });
      if (result.error) throw result.error;
      break;
    }
    case "save_note": {
      const note = noteInput.parse(body.note);
      const result = note.id
        ? await client
            .from("tick_notes")
            .update({
              title: note.title,
              content: note.content,
              format: note.format,
            })
            .eq("id", note.id)
            .select()
            .single()
        : await client
            .from("tick_notes")
            .insert({
              title: note.title,
              content: note.content,
              format: note.format,
              position: note.position ?? 0,
              user_id: userId,
            })
            .select()
            .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    case "delete_note": {
      const result = await client
        .from("tick_notes")
        .delete()
        .eq("id", z.uuid().parse(body.id));
      if (result.error) throw result.error;
      break;
    }
    case "save_list": {
      const title = z.string().trim().min(1).max(80).parse(body.title);
      const icon = listIconInput.parse(body.icon);
      const result = body.id
        ? await client
            .from("tick_lists")
            .update({ title, icon })
            .eq("id", z.uuid().parse(body.id))
            .select()
            .single()
        : await client
            .from("tick_lists")
            .insert({
              title,
              icon,
              user_id: userId,
              position: z
                .number()
                .int()
                .min(0)
                .max(1000)
                .parse(body.position ?? 0),
            })
            .select()
            .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    case "delete_list": {
      const result = await client
        .from("tick_lists")
        .delete()
        .eq("id", z.uuid().parse(body.id));
      if (result.error) throw result.error;
      break;
    }
    case "save_profile": {
      const profile = profileInput.parse(body.profile);
      const result = await client
        .from("tick_profiles")
        .upsert({ user_id: userId, ...profile })
        .select("display_name,avatar_data")
        .single();
      if (result.error) throw result.error;
      data = result.data;
      break;
    }
    default:
      throw new Error("Unknown action.");
  }
  return data;
}
