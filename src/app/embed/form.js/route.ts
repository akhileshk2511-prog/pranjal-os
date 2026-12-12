// GET /embed/form.js: the embeddable lead form snippet (no iframe). See src/modules/campaigns/embed-script.ts.
import { EMBED_SCRIPT } from '@/modules/campaigns/embed-script';

export function GET(): Response {
  return new Response(EMBED_SCRIPT, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
