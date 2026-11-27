create function public.tick_wishlist_page(
  requested_page integer, sort_by text, status_filter text, search_text text,
  category_filter text[], include_categories boolean, photos_only boolean default false
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with matched as materialized (
    select id, title, currency, position, created_at,
      coalesce(price_min_cents, price_max_cents) as price
    from public.tick_wishlist
    where user_id = (select auth.uid())
      and (not photos_only or image_path is not null)
      and (
        status_filter = 'All wishes'
        or (status_filter = 'Wanted' and acquired_at is null)
        or (status_filter = 'Acquired' and acquired_at is not null)
      )
      and (
        cardinality(category_filter) = 0
        or exists (
          select 1 from unnest(categories) as tag(name)
          join unnest(category_filter) as selected(name)
            on lower(tag.name) = lower(selected.name)
        )
      )
      and (
        search_text = ''
        or strpos(lower(title || ' ' || array_to_string(categories, ' ') || ' ' || notes), lower(search_text)) > 0
      )
  ), metrics as (
    select count(*)::integer as total,
      least(greatest(requested_page, 1), greatest(((count(*) - 1) / 24 + 1)::integer, 1)) as page
    from matched
  ), ranked as (
    select id, row_number() over (
      order by
        case when sort_by = 'title' then lower(title) end,
        case when sort_by = 'newest' then created_at end desc,
        case when sort_by in ('price-asc', 'price-desc') then
          case when price is null then 3
            when currency = 'PEN' then 0 when currency = 'USD' then 1 else 2 end
        end,
        case when sort_by = 'price-asc' then price end asc nulls last,
        case when sort_by = 'price-desc' then price end desc nulls last,
        position asc nulls first, created_at desc, id
    ) as ordinal from matched
  )
  select jsonb_build_object(
    'total', metrics.total,
    'page', metrics.page,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'title', w.title, 'categories', w.categories,
        'currency', w.currency, 'price_min_cents', w.price_min_cents, 'price_max_cents', w.price_max_cents,
        'links', w.links, 'image_path', w.image_path, 'position', w.position,
        'acquired_at', w.acquired_at, 'created_at', w.created_at
      ) order by r.ordinal)
      from ranked r join public.tick_wishlist w on w.id = r.id
      where r.ordinal between (metrics.page - 1) * 24 + 1 and metrics.page * 24
    ), '[]'::jsonb),
    'categories', case when include_categories then coalesce((
      select jsonb_agg(name order by lower(name))
      from (
        select min(tag.name) as name
        from public.tick_wishlist w cross join unnest(w.categories) as tag(name)
        where w.user_id = (select auth.uid()) group by lower(tag.name)
      ) names
    ), '[]'::jsonb) end
  ) from metrics;
$$;
revoke all on function public.tick_wishlist_page(integer, text, text, text, text[], boolean, boolean) from public, anon;
grant execute on function public.tick_wishlist_page(integer, text, text, text, text[], boolean, boolean) to authenticated;

-- Reorder only the positions occupied by the wishes shown on the current page.
create or replace function public.tick_reorder_wishes(ordered_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if cardinality(ordered_ids) < 2 or cardinality(ordered_ids) > 2000
    or (select count(distinct id) from unnest(ordered_ids) ids(id)) <> cardinality(ordered_ids)
  then raise exception 'Invalid wishlist order'; end if;
  perform pg_advisory_xact_lock(hashtextextended((select auth.uid())::text, 761));
  if (select count(*) from public.tick_wishlist
      where user_id = (select auth.uid()) and id = any(ordered_ids)) <> cardinality(ordered_ids)
  then raise exception 'Wishlist has changed'; end if;
  with current_order as materialized (
    select id, (row_number() over (order by position asc nulls first, created_at desc, id) - 1)::integer as slot
    from public.tick_wishlist where user_id = (select auth.uid())
  ), selected_slots as (
    select slot, row_number() over (order by slot) as ordinal
    from current_order where id = any(ordered_ids)
  ), new_order as (
    select ids.id, selected_slots.slot from unnest(ordered_ids) with ordinality ids(id, ordinal)
    join selected_slots using (ordinal)
    union all
    select id, slot from current_order where not (id = any(ordered_ids))
  )
  update public.tick_wishlist wish set position = new_order.slot
  from new_order where wish.id = new_order.id and wish.user_id = (select auth.uid())
    and wish.position is distinct from new_order.slot;
end;
$$;
