// Minimal MCP client for the hosted Concordium Agent Registry MCP service.
const ENDPOINT = 'https://agent-registry-mcp.concordium.com/mcp';
let sessionId = null;
let nextId = 1;

async function rpc(method, params) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
  });
  const sid = res.headers.get('mcp-session-id');
  if (sid) sessionId = sid;
  const text = await res.text();
  // Responses may be plain JSON or SSE (data: {...} lines)
  let payload = null;
  if (text.trim().startsWith('{')) {
    payload = JSON.parse(text);
  } else {
    for (const line of text.split('\n')) {
      if (line.startsWith('data:')) {
        try {
          payload = JSON.parse(line.slice(5).trim());
        } catch {}
      }
    }
  }
  if (!payload) throw new Error('No JSON-RPC payload in response: ' + text.slice(0, 200));
  if (payload.error) throw new Error('RPC error: ' + JSON.stringify(payload.error));
  return payload.result;
}

export async function initMcp() {
  await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'neng-verified', version: '1.0.0' },
  });
  // notification (no id expected, but send via rpc-less fetch)
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  }).catch(() => {});
}

export async function listTools() {
  return rpc('tools/list', {});
}

export async function callTool(name, args) {
  const result = await rpc('tools/call', { name, arguments: args });
  // MCP tool results: { content: [{type:'text', text}], structuredContent?, isError? }
  if (result?.structuredContent) return result.structuredContent;
  const textPart = result?.content?.find((c) => c.type === 'text')?.text;
  if (textPart) {
    try {
      return JSON.parse(textPart);
    } catch {
      return textPart;
    }
  }
  return result;
}
