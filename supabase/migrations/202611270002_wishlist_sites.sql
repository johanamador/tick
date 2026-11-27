create table public.tick_wishlist_sites (
  user_id uuid not null references auth.users(id) on delete cascade,
  domain text not null check (
    char_length(domain) <= 253
    and domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  primary key (user_id, domain)
);

alter table public.tick_wishlist_sites enable row level security;
revoke all on public.tick_wishlist_sites from anon;
grant select, insert, update on public.tick_wishlist_sites to authenticated;
create policy "Private admin wishlist sites" on public.tick_wishlist_sites for all to authenticated
  using (user_id = (select auth.uid()) and exists(select 1 from public.tick_admins where user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists(select 1 from public.tick_admins where user_id = (select auth.uid())));
