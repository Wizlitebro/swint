import { db, env, handler, HttpError, json, safeEqual } from '../_shared/util.ts';
import { getFirebaseServiceAccount, googleAccessToken, sendFcmMessage } from '../_shared/fcm.ts';

Deno.serve(handler(async (req) => {
  const expectedSecret = env('PAYMENT_REMINDER_CRON_SECRET');
  if (!expectedSecret) throw new HttpError(503, 'Payment reminder scheduling is not configured.');
  const suppliedSecret = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!safeEqual(suppliedSecret, expectedSecret)) throw new HttpError(401, 'Unauthorized.');

  const now = new Date();
  const nowIso = now.toISOString();
  const dueWithin = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data: items, error: itemsError } = await db.from('items')
    .select('id,title,deadline')
    .eq('status', 'open')
    .eq('is_draft', false)
    .is('archived_at', null)
    .not('deadline', 'is', null)
    .gt('deadline', nowIso)
    .lte('deadline', dueWithin);
  if (itemsError) throw itemsError;

  let account: ReturnType<typeof getFirebaseServiceAccount> | null = null;
  let accessToken: string | null = null;
  let sent = 0;
  let failed = 0;

  for (const item of items || []) {
    const deadline = new Date(item.deadline);
    const hoursUntilDue = (deadline.getTime() - now.getTime()) / (60 * 60 * 1000);
    const dueInText = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(deadline);

    for (const daysBefore of [3, 1]) {
      if (hoursUntilDue > daysBefore * 24 || hoursUntilDue <= daysBefore * 24 - 4) continue;

      const { data: recipients, error: recipientError } = await db.rpc('get_payment_reminder_recipients', {
        p_item_id: item.id,
      });
      if (recipientError) throw recipientError;
      const tokensByUser = new Map<string, string[]>();
      for (const recipient of recipients || []) {
        const tokens = tokensByUser.get(recipient.user_id) || [];
        tokens.push(recipient.token);
        tokensByUser.set(recipient.user_id, tokens);
      }

      for (const [userId, tokens] of tokensByUser) {
        const { data: claimed, error: claimError } = await db.rpc('claim_payment_reminder', {
          p_user_id: userId,
          p_item_id: item.id,
          p_deadline_at: item.deadline,
          p_days_before: daysBefore,
        });
        if (claimError) throw claimError;
        if (!claimed) continue;

        if (!account) account = getFirebaseServiceAccount();
        if (!accessToken) accessToken = await googleAccessToken(account);
        const firebaseAccount = account;
        const fcmAccessToken = accessToken;
        const notification = {
          title: 'Payment due reminder',
          body: `${item.title} is due ${dueInText}. Open Swint to review the payment.`,
        };
        let delivered = 0;
        const providerFailures: number[] = [];

        for (const token of tokens) {
          const response = await sendFcmMessage(
            firebaseAccount.project_id,
            fcmAccessToken,
            token,
            notification,
            { ...notification, url: '/student' },
          );
          if (response.ok) {
            delivered += 1;
          } else {
            providerFailures.push(response.status);
            if (response.status === 404 || response.status === 410) {
              const { error: disableError } = await db.from('push_subscriptions')
                .update({ enabled: false }).eq('token', token);
              if (disableError) throw disableError;
            }
          }
        }

        const status = delivered ? 'sent' : 'failed';
        const { error: updateError } = await db.from('payment_reminder_dispatches')
          .update({
            status,
            sent_at: delivered ? new Date().toISOString() : null,
            last_error: delivered ? null : `FCM rejected all device notifications (HTTP ${providerFailures.join(', ')}).`,
          })
          .eq('user_id', userId)
          .eq('item_id', item.id)
          .eq('deadline_at', item.deadline)
          .eq('days_before', daysBefore);
        if (updateError) throw updateError;

        if (delivered) sent += 1;
        else failed += 1;
      }
    }
  }

  return json({ sent, failed });
}));
