alter table public.tick_wishlist
  add column categories text[] not null default '{}' check (
    cardinality(categories) <= 8
    and array_position(categories, null) is null
    and char_length(array_to_string(categories, '')) <= 384
  ),
  add column position integer check (position >= 0);

update public.tick_wishlist set categories = array[category]
where btrim(category) <> '';

create index tick_wishlist_order on public.tick_wishlist
  (user_id, position asc nulls first, created_at desc, id);

alter table public.tick_wishlist_sites add column logo_data text check (
  logo_data is null or (
    char_length(logo_data) <= 32791
    and logo_data ~ '^data:image/webp;base64,[A-Za-z0-9+/]+={0,2}$'
  )
);

create function public.tick_reorder_wishes(ordered_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if cardinality(ordered_ids) > 2000 then raise exception 'Too many wishes'; end if;
  update public.tick_wishlist as wish set position = (ordering.position - 1)::integer
    from unnest(ordered_ids) with ordinality as ordering(id, position)
    where wish.id = ordering.id and wish.user_id = (select auth.uid());
end;
$$;
revoke all on function public.tick_reorder_wishes(uuid[]) from public, anon;
grant execute on function public.tick_reorder_wishes(uuid[]) to authenticated;
