create table profiles (id uuid primary key references auth.users on delete cascade,
  username text unique not null check (length(username) between 3 and 20), avatar_url text);
create table stats (id uuid primary key references profiles on delete cascade,
  split jsonb not null default '{}', prs jsonb not null default '[]');
create table friendships (from_id uuid references profiles on delete cascade,
  to_id uuid references profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  primary key (from_id, to_id), check (from_id <> to_id));
create unique index on friendships (least(from_id,to_id), greatest(from_id,to_id));
alter table profiles enable row level security;
alter table stats enable row level security;
alter table friendships enable row level security;
create policy read on profiles for select to authenticated using (true);
create policy own on profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy own on stats for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy friends on stats for select to authenticated using (exists (select 1 from friendships f
  where f.status = 'accepted' and ((f.from_id = auth.uid() and f.to_id = stats.id) or (f.to_id = auth.uid() and f.from_id = stats.id))));
create policy see on friendships for select to authenticated using (auth.uid() in (from_id, to_id));
create policy ask on friendships for insert to authenticated with check (from_id = auth.uid() and status = 'pending');
create policy accept on friendships for update to authenticated using (to_id = auth.uid()) with check (to_id = auth.uid());
create policy remove on friendships for delete to authenticated using (auth.uid() in (from_id, to_id));
revoke update on friendships from authenticated;
grant update (status) on friendships to authenticated;
insert into storage.buckets (id, name, public) values ('avatars','avatars',true);
create policy avatar_own on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
