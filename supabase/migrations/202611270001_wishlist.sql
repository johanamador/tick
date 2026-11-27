create table public.tick_wishlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  category text not null default '' check (char_length(category) <= 48),
  notes text not null default '' check (char_length(notes) <= 2000),
  currency text not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  price_min_cents integer check (price_min_cents between 0 and 2000000000),
  price_max_cents integer check (price_max_cents between 0 and 2000000000),
  links text[] not null default '{}' check (
    cardinality(links) <= 8 and array_position(links, null) is null
    and char_length(array_to_string(links, '')) <= 12800
  ),
  image_path text check (
    image_path is null or (
      image_path like (user_id::text || '/' || id::text || '/%')
      and image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]webp$'
    )
  ),
  acquired_at timestamptz,
  created_at timestamptz not null default now(),
  check (price_min_cents <= price_max_cents)
);

create index tick_wishlist_owner on public.tick_wishlist (user_id, created_at desc, id);
alter table public.tick_wishlist enable row level security;
revoke all on public.tick_wishlist from anon;
grant select, insert, update, delete on public.tick_wishlist to authenticated;
create policy "Private admin wishlist" on public.tick_wishlist for all to authenticated
  using (user_id = (select auth.uid()) and exists(select 1 from public.tick_admins where user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists(select 1 from public.tick_admins where user_id = (select auth.uid())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tick-wishlist', 'tick-wishlist', false, 98304, array['image/webp']);

create policy "Private admin wishlist images" on storage.objects for all to authenticated
  using (
    bucket_id = 'tick-wishlist'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists(select 1 from public.tick_admins where user_id = (select auth.uid()))
  )
  with check (
    bucket_id = 'tick-wishlist'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.]webp$'
    and exists(select 1 from public.tick_admins where user_id = (select auth.uid()))
  );
