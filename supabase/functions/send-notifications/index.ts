import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { getFirebaseServiceAccount, googleAccessToken, sendFcmMessage } from '../_shared/fcm.ts';

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  if (!['super_admin', 'institution_admin'].includes(me.role)) throw new HttpError(403, 'Only administrators can send notifications.');
  const { announcement_id } = await req.json();
  if (!announcement_id) throw new HttpError(400, 'Announcement ID is required.');

  const { data: announcement, error: announcementError } = await db.from('platform_announcements')
    .select('id,title,body,scope,target_school_id,target_role,target_user_id,created_by')
    .eq('id', announcement_id)
    .maybeSingle();
  if (announcementError) throw announcementError;
  if (!announcement) throw new HttpError(404, 'Announcement not found.');
  if (me.role !== 'super_admin' && announcement.created_by !== me.id) throw new HttpError(403, 'You cannot send this announcement.');

  const serviceAccount = getFirebaseServiceAccount();

  let profilesQuery = db.from('profiles').select('id,role,school_id').is('disabled_at', null);
  if (announcement.scope === 'institution') profilesQuery = profilesQuery.eq('school_id', announcement.target_school_id);
  if (announcement.scope === 'role') {
    profilesQuery = profilesQuery.eq('role', announcement.target_role);
    if (announcement.target_school_id) profilesQuery = profilesQuery.eq('school_id', announcement.target_school_id);
  }
  if (announcement.scope === 'user') profilesQuery = profilesQuery.eq('id', announcement.target_user_id);
  const { data: profiles, error: profilesError } = await profilesQuery;
  if (profilesError) throw profilesError;
  const userIds = (profiles || []).map((profile) => profile.id);
  if (!userIds.length) return json({ sent: 0, failed: 0 });

  const { data: subscriptions, error: subscriptionsError } = await db.from('push_subscriptions')
    .select('token,user_id')
    .eq('enabled', true)
    .in('user_id', userIds);
  if (subscriptionsError) throw subscriptionsError;

  const accessToken = await googleAccessToken(serviceAccount);
  let sent = 0;
  let failed = 0;
  for (const subscription of subscriptions || []) {
    const response = await sendFcmMessage(
      serviceAccount.project_id,
      accessToken,
      subscription.token,
      { title: announcement.title || 'Important Notice', body: announcement.body },
      { title: announcement.title || 'Important Notice', body: announcement.body, url: '/' },
    );
    if (response.ok) {
      sent++;
    } else {
      failed++;
      const status = response.status;
      if (status === 404 || status === 410) {
        await db.from('push_subscriptions').update({ enabled: false }).eq('token', subscription.token);
      }
    }
  }
  return json({ sent, failed });
}));
