// GET /api/v1/openapi.json: OpenAPI 3.1 document generated from the zod contracts.
import { buildOpenApi } from '../_lib/openapi';

export async function GET(req: Request): Promise<Response> {
  return Response.json(buildOpenApi(new URL(req.url).origin), { headers: { 'Cache-Control': 'public, max-age=300' } });
}
