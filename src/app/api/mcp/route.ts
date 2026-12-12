// MCP endpoint (Streamable HTTP, stateless, JSON responses). Auth: Authorization: Bearer <API key>. The server is
// built per request for the key owner, so every tool call applies their role and record visibility.
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { apiError, authenticateApi, clientIp } from '@/modules/api-keys/auth';
import { buildMcpServer } from '@/modules/mcp/server';
import { sessionForApiKey } from '@/modules/mcp/principal';

const MAX_BODY = 64 * 1024;

async function handle(req: Request): Promise<Response> {
  // Any valid scope gets in; each tool checks the scope it needs.
  let auth = await authenticateApi(req, 'leads:read');
  if (!auth.ok && auth.response.status === 403) auth = await authenticateApi(req, 'listings:read');
  if (!auth.ok && auth.response.status === 403) auth = await authenticateApi(req, 'leads:write');
  if (!auth.ok) return auth.response;
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_BODY) return apiError(413, 'too_large', 'Request body too large');
  const session = await sessionForApiKey(auth.principal.keyId, auth.principal.orgId);
  if (!session) return apiError(403, 'forbidden', 'The person who created this key is no longer active, so it cannot use MCP');
  const server = buildMcpServer({ principal: auth.principal, session, ip: clientIp(req), userAgent: req.headers.get('user-agent')?.slice(0, 500) ?? null });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    for (const [k, v] of Object.entries(auth.headers)) res.headers.set(k, v);
    return res;
  } finally {
    void server.close().catch(() => {});
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
