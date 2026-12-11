import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

const IMAGE_BUCKET = 'item-images';

type PageResponse<T> = { data: T[] | null; error: { message: string } | null };
type ActivityItem = { id: string; image_urls: string[] | null };

async function readPages<T>(loadPage: (offset: number) => PromiseLike<PageResponse<T>>, failureMessage: string) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await loadPage(offset);
    if (error) throw new HttpError(500, `${failureMessage}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

function itemImagePath(url: string) {
  try {
    const pathname = new URL(url).pathname;
    const marker = '/storage/v1/object/public/item-images/';
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const path = decodeURIComponent(pathname.slice(markerIndex + marker.length));
    return path && path.split('/').every((part) => part && part !== '..' && part !== '.') ? path : null;
  } catch {
    return null;
  }
}

Deno.serve(handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to clear activity.');
  const actor = await requireUser(req);
  if (actor.role !== 'super_admin') throw new HttpError(403, 'Only the Super Admin can clear activity.');

  const body = await req.json().catch(() => ({}));
  const sinceMs = typeof body.since === 'string' ? Date.parse(body.since) : Number.NaN;
  if (!Number.isFinite(sinceMs) || sinceMs > Date.now()) {
    throw new HttpError(400, 'Choose a valid start time that is not in the future.');
  }
  const since = new Date(sinceMs).toISOString();

  const items = await readPages(
    (offset) => db.from('items').select('id,image_urls').gte('created_at', since).order('id').range(offset, offset + 999),
    'Could not inspect items before activity cleanup',
  ) as ActivityItem[];

  const historicalPaymentItemIds = new Set<string>();
  const itemIds = items.map((item) => item.id);
  for (let index = 0; index < itemIds.length; index += 100) {
    const batch = itemIds.slice(index, index + 100);
    const historicalPayments = await readPages(
      (offset) => db.from('payments').select('item_id').in('item_id', batch).lt('created_at', since).order('item_id').range(offset, offset + 999),
      'Could not check older payment history',
    );
    historicalPayments.forEach((payment) => historicalPaymentItemIds.add(payment.item_id));
  }

  let result: Record<string, unknown> | null;
  let wipeError: { message: string } | null;
  try {
    ({ data: result, error: wipeError } = await db.rpc('admin_wipe_activity_since', {
      p_since: since,
      p_admin_id: actor.id,
    }));
  } catch (error) {
    console.error('Activity cleanup could not be confirmed:', error);
    throw new HttpError(500, 'Supabase could not confirm the activity cleanup. Check the Admin dashboard before retrying.');
  }
  if (wipeError) {
    console.error('Activity cleanup failed:', wipeError);
    throw new HttpError(500, `Activity could not be cleared: ${wipeError.message}`);
  }
  if (!result) throw new HttpError(500, 'Supabase did not return the activity cleanup result.');

  const { item_ids: deletedItemData, ...summary } = result;
  const deletedItemIds = new Set<string>(Array.isArray(deletedItemData) ? deletedItemData.map(String) : []);
  const paths = [...new Set(items
    .filter((item) => deletedItemIds.has(item.id) && !historicalPaymentItemIds.has(item.id))
    .flatMap((item) => item.image_urls || [])
    .map(itemImagePath)
    .filter((path): path is string => path !== null))];
  const imageErrors: string[] = [];
  for (let offset = 0; offset < paths.length; offset += 100) {
    try {
      const { error } = await db.storage.from(IMAGE_BUCKET).remove(paths.slice(offset, offset + 100));
      if (error) {
        console.error('Some item images could not be removed during activity cleanup:', error);
        imageErrors.push(error.message);
      }
    } catch (error) {
      console.error('Item image cleanup could not be confirmed:', error);
      imageErrors.push(error instanceof Error ? error.message : 'Unknown storage error');
    }
  }

  return json({
    ...summary,
    image_cleanup_warning: imageErrors.length
      ? 'Activity was cleared, but some stored item photos could not be removed. Review the item-images bucket.'
      : null,
  });
}));
