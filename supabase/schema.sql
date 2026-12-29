-- 漫遊圖集 Roam Atlas：雲端同步資料表
-- 使用方式：Supabase Dashboard > SQL Editor，貼上整份內容後按 Run。可重複執行，不會刪除資料。

begin;

create table if not exists public.travel_items (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted    boolean     not null default false,
  primary key (user_id, kind, id),
  constraint travel_items_kind_check check (kind in ('record', 'plan')),
  constraint travel_items_id_check   check (char_length(id) between 1 and 100),
  constraint travel_items_data_check check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 65536)
);

comment on table public.travel_items is '漫遊圖集：旅遊紀錄（record）與行程（plan），deleted 為刪除標記';

-- 「較新的修改優先」由資料庫把關，避免兩台裝置同時上傳時舊資料蓋掉新資料：
-- 1. 裝置時鐘過快時，修改時間不會超過伺服器目前時間。
-- 2. 比現有資料舊的更新直接略過（回傳 null 代表不更新該列，也不會出現在回應中）。
-- 3. 刪除時清空內容，只留下刪除標記。
create or replace function public.travel_items_before_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.date_trunc('milliseconds', least(new.updated_at, pg_catalog.clock_timestamp()));
  if new.deleted then
    new.data := '{}'::jsonb;
  end if;
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  return new;
end;
$$;

revoke all on function public.travel_items_before_write() from public, anon, authenticated;

drop trigger if exists travel_items_before_write on public.travel_items;
create trigger travel_items_before_write
  before insert or update on public.travel_items
  for each row execute function public.travel_items_before_write();

-- 權限：未登入者（anon）沒有任何權限；登入者只能讀取、新增、修改自己的資料列。
-- 刪除以 deleted 標記處理，因此不開放 delete。
alter table public.travel_items enable row level security;

revoke all on table public.travel_items from public, anon, authenticated;
grant select, insert, update on table public.travel_items to authenticated;

drop policy if exists "travel_items_select_own" on public.travel_items;
create policy "travel_items_select_own" on public.travel_items
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "travel_items_insert_own" on public.travel_items;
create policy "travel_items_insert_own" on public.travel_items
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "travel_items_update_own" on public.travel_items;
create policy "travel_items_update_own" on public.travel_items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;

-- 讓 Data API 立即認得新資料表。
notify pgrst, 'reload schema';
