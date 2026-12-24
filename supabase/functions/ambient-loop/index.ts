import { generateAmbientLoop } from './audio.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'public, max-age=86400, s-maxage=86400',
  'Content-Type': 'application/octet-stream',
  'X-Content-Type-Options': 'nosniff',
};

let cachedLoop: Uint8Array | null = null;

Deno.serve((request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers });

  try {
    cachedLoop ??= generateAmbientLoop();
    return new Response(cachedLoop.slice(), { status: 200, headers });
  } catch (error) {
    console.error('Could not generate the ambient audio loop:', error);
    return new Response('Ambient audio is temporarily unavailable.', { status: 500, headers });
  }
});
