-- Run after social.sql
create function is_friend(u uuid) returns boolean language sql stable as $$
  select exists (select 1 from friendships where status = 'accepted'
    and ((from_id = auth.uid() and to_id = u) or (to_id = auth.uid() and from_id = u))) $$;
create table posts (id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  image_url text not null, caption text not null default '', created_at timestamptz default now());
create table likes (post_id bigint references posts on delete cascade,
  user_id uuid references profiles on delete cascade, primary key (post_id, user_id));
create table comments (id bigint generated always as identity primary key,
  post_id bigint not null references posts on delete cascade,
  user_id uuid not null references profiles on delete cascade, body text not null check (length(body) between 1 and 500));
create table messages (id bigint generated always as identity primary key,
  from_id uuid not null references profiles on delete cascade,
  to_id uuid not null references profiles on delete cascade,
  body text not null check (length(body) between 1 and 2000), created_at timestamptz default now());
alter table posts enable row level security;
alter table likes enable row level security;
alter table comments enable row level security;
alter table messages enable row level security;
create policy see on posts for select to authenticated using (user_id = auth.uid() or is_friend(user_id));
create policy add on posts for insert to authenticated with check (user_id = auth.uid());
create policy del on posts for delete to authenticated using (user_id = auth.uid());
create policy see on likes for select to authenticated using (exists (select 1 from posts p where p.id = post_id));
create policy add on likes for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from posts p where p.id = post_id));
create policy del on likes for delete to authenticated using (user_id = auth.uid());
create policy see on comments for select to authenticated using (exists (select 1 from posts p where p.id = post_id));
create policy add on comments for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from posts p where p.id = post_id));
create policy see on messages for select to authenticated using (auth.uid() in (from_id, to_id));
create policy add on messages for insert to authenticated with check (from_id = auth.uid() and is_friend(to_id));
insert into storage.buckets (id, name, public) values ('posts','posts',true);
create policy post_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (storage.foldername(name))[1] = auth.uid()::text);
