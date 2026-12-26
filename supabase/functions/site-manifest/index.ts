import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
};
const appOrigin = 'https://swint-2027.web.app';
const legacySiteFavicon = new URL('https://nuukknqtpugtknqyygbp.supabase.co/storage/v1/object/public/site-assets/site-favicon/78e0d086-03da-49c2-bd29-3e9aee2a7e3f.png');

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Site manifest cannot load settings because Supabase server credentials are unavailable.');
    return Response.json({ error: 'Site manifest is temporarily unavailable.' }, { status: 503, headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.from('site_settings')
    .select('value,updated_at')
    .eq('key', 'public')
    .single();
  if (error) {
    console.error('Could not load public site settings for the manifest:', error);
    return Response.json({ error: 'Site manifest is temporarily unavailable.' }, { status: 503, headers: corsHeaders });
  }

  const settings = data.value || {};
  const savedIcons = settings.faviconIcons || {};
  const resolveIcon = (value: unknown, fallback: string) => {
    const candidate = typeof value === 'string' && value.trim() ? value.trim() : fallback;
    let resolved: URL;
    try {
      resolved = new URL(candidate, appOrigin);
    } catch {
      resolved = new URL(fallback, appOrigin);
    }
    if (!['https:', 'http:'].includes(resolved.protocol)) resolved = new URL(fallback, appOrigin);
    if (resolved.origin === legacySiteFavicon.origin && resolved.pathname === legacySiteFavicon.pathname) {
      resolved = new URL(fallback, appOrigin);
    }
    if (data.updated_at) resolved.searchParams.set('v', data.updated_at);
    return resolved.href;
  };
  const iconType = (src: string) => {
    const pathname = new URL(src).pathname.toLowerCase();
    return pathname.endsWith('.webp') ? 'image/webp'
      : pathname.endsWith('.jpg') || pathname.endsWith('.jpeg') ? 'image/jpeg'
        : 'image/png';
  };
  const pwa192 = resolveIcon(savedIcons.pwa192 || settings.faviconUrl, '/favicon-192.png');
  const pwa512 = resolveIcon(savedIcons.pwa512 || settings.faviconUrl, '/favicon-512.png');
  const icons = [
    { src: pwa192, ...(savedIcons.pwa192 ? { sizes: '192x192' } : {}), type: iconType(pwa192), purpose: 'any' },
    { src: pwa512, ...(savedIcons.pwa512 ? { sizes: '512x512' } : {}), type: iconType(pwa512), purpose: 'any' },
  ];
  const manifest = {
    id: `${appOrigin}/`,
    name: "Swint' — Campus payments with proof",
    short_name: "Swint'",
    description: 'Pay campus dues and keep receipts available offline.',
    start_url: `${appOrigin}/`,
    scope: `${appOrigin}/`,
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0b0f17',
    icons,
  };
  return Response.json(manifest, {
    headers: {
      ...corsHeaders,
      'Cache-Control': 'no-store, max-age=0',
      'Content-Type': 'application/manifest+json; charset=utf-8',
    },
  });
});
