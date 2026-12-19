alter table public.items add column if not exists closed_at timestamptz;

update public.items
set closed_at = created_at
where status = 'closed'
  and closed_at is null;

create index if not exists items_closed_retention_idx
  on public.items (closed_at)
  where status = 'closed';

create or replace function public.lecturer_delete_closed_item(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  item_row public.items%rowtype;
  image_urls text[];
begin
  select * into item_row
  from public.items
  where id = p_item_id
  for update;

  if not found then
    raise exception 'Item not found.';
  end if;
  if item_row.created_by <> public.app_uid() then
    raise exception 'Only the item creator can delete this item.';
  end if;
  if item_row.status <> 'closed' then
    raise exception 'Close the item before deleting it.';
  end if;
  if exists (select 1 from public.payments where item_id = p_item_id) then
    raise exception 'This item has payment history and cannot be permanently deleted.';
  end if;

  image_urls := coalesce(item_row.image_urls, '{}');
  delete from public.items where id = p_item_id;
  return jsonb_build_object('deleted', true, 'image_urls', to_jsonb(image_urls));
end;
$$;

revoke all on function public.lecturer_delete_closed_item(uuid) from public, anon;
grant execute on function public.lecturer_delete_closed_item(uuid) to authenticated;

create or replace function public.lecturer_purge_expired_closed_items()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_images text[];
begin
  with removed as (
    delete from public.items i
    where i.created_by = public.app_uid()
      and i.status = 'closed'
      and i.closed_at is not null
      and i.closed_at <= now() - interval '10 days'
      and not exists (select 1 from public.payments p where p.item_id = i.id)
    returning i.image_urls
  )
  select coalesce(array_agg(url), '{}')
  into deleted_images
  from removed r
  cross join lateral unnest(r.image_urls) url;

  deleted_images := coalesce(deleted_images, '{}');
  return jsonb_build_object('deleted_images', to_jsonb(deleted_images));
end;
$$;

revoke all on function public.lecturer_purge_expired_closed_items() from public, anon;
grant execute on function public.lecturer_purge_expired_closed_items() to authenticated;

grant update (closed_at) on public.items to authenticated;
