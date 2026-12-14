/**
 * @req docguard.evidence-scoped-verification#SC-004
 * MCP Streamable HTTP transport — `docguard mcp --transport http`.
 *
 * Spawns the real server on an ephemeral port and exercises the transport
 * with fetch: initialize (session header), tools/list, tools/call,
 * notifications-only (202), auth (401), GET (405), and the non-loopback
 * bind refusal without an api-key.
 */
import { makeTempDir } from './helpers/temp-dir.mjs';
import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { request as httpRequest } from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../cli/docguard.mjs', import.meta.url));
const API_KEY = 'test-key-123';

function rpc(method, params, id = 1) {
  return { jsonrpc: '2.0', id, method, params };
}

describe('docguard mcp --transport http', () => {
  let dir;
  let proc;
  let base;

  before(async () => {
    dir = makeTempDir('docguard-mcphttp-');
    writeFileSync(join(dir, '.docguard.json'),
      JSON.stringify({ projectName: 't', profile: 'starter', version: '0.5' }));
    // Port 0 → OS-assigned; the startup banner on stderr carries the real port.
    proc = spawn('node', [CLI, 'mcp', '--transport', 'http', '--port', '0', '--api-key', API_KEY, '--dir', dir], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    base = await new Promise((resolvePort, reject) => {
      let buf = '';
      const t = setTimeout(() => reject(new Error(`server did not start: ${buf}`)), 15000);
      proc.stderr.on('data', (c) => {
        buf += c;
        const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)(\/\S*)/);
        if (m) { clearTimeout(t); resolvePort(`http://127.0.0.1:${m[1]}${m[2]}`); }
      });
      proc.on('exit', (code) => reject(new Error(`server exited early (${code}): ${buf}`)));
    });
  });

  after(() => {
    if (proc) proc.kill();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const post = (body, headers = {}) => fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}`, ...headers },
    body: JSON.stringify(body),
  });

  it('initialize returns serverInfo and issues an Mcp-Session-Id header', async () => {
    const res = await post(rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {} }));
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('mcp-session-id'), 'session id header expected on initialize');
    const body = await res.json();
    assert.equal(body.result.serverInfo.name, 'docguard');
  });

  it('tools/list returns the read-only tools', async () => {
    const res = await post(rpc('tools/list', {}, 2));
    const body = await res.json();
    const names = body.result.tools.map(t => t.name);
    assert.deepEqual(names.sort(), [
      'docguard_anchors', 'docguard_diagnose', 'docguard_doc_structure', 'docguard_docs_for_path', 'docguard_explain', 'docguard_guard', 'docguard_read_section', 'docguard_report', 'docguard_requirement', 'docguard_score', 'docguard_search_docs', 'docguard_task_context', 'docguard_verify_claims', 'docguard_verify_evidence',
    ]);
  });

  it('tools/call docguard_explain works end-to-end over HTTP', async () => {
    const res = await post(rpc('tools/call', { name: 'docguard_explain', arguments: { code: 'STR001' } }, 3));
    const body = await res.json();
    assert.equal(body.result.isError, undefined);
    assert.match(body.result.content[0].text, /STR001/);
  });

  it('a notifications-only body gets 202 with no content', async () => {
    const res = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(res.status, 202);
  });

  it('rejects requests without the api-key (401), accepts X-API-Key', async () => {
    const bad = await fetch(base, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(rpc('ping', {}, 4)),
    });
    assert.equal(bad.status, 401);
    const viaHeader = await fetch(base, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify(rpc('ping', {}, 5)),
    });
    assert.equal(viaHeader.status, 200);
  });

  it('GET is 405 (no SSE stream offered); unknown path is 404; bad JSON is 400', async () => {
    const g = await fetch(base, { method: 'GET', headers: { authorization: `Bearer ${API_KEY}` } });
    assert.equal(g.status, 405);
    const nf = await fetch(base.replace('/mcp', '/nope'), {
      method: 'POST', headers: { authorization: `Bearer ${API_KEY}` }, body: '{}',
    });
    assert.equal(nf.status, 404);
    const bad = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
      body: '{not json',
    });
    assert.equal(bad.status, 400);
  });

  it('rejects browser cross-site origins (DNS-rebinding guard)', async () => {
    const res = await post(rpc('ping', {}, 6), { origin: 'https://evil.example.com' });
    assert.equal(res.status, 403);
  });

  it('refuses to bind a non-loopback host without an api-key', () => {
    const r = spawnSync('node', [CLI, 'mcp', '--transport', 'http', '--host', '0.0.0.0', '--port', '0', '--dir', dir], {
      encoding: 'utf-8', timeout: 10000, env: { ...process.env, DOCGUARD_API_KEY: '' },
    });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /refusing to bind/);
  });

  it('enforces loopback Host check (403), Content-Type (415), project confinement, wildcard bind Host, and --allowed-hosts', async () => {
    const rawPost = (port, path, headers, body) => new Promise((resolveReq, rejectReq) => {
      const req = httpRequest({ hostname: '127.0.0.1', port, path, method: 'POST', headers }, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => resolveReq({ status: res.statusCode, body: data }));
      });
      req.on('error', rejectReq);
      req.end(body);
    });

    const loopbackPort = Number(new URL(base).port);

    // 1. Loopback rejects foreign Host header (403 DNS rebinding protection)
    const badHost = await rawPost(
      loopbackPort,
      '/mcp',
      { Host: 'evil.example:8585', 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
      JSON.stringify(rpc('ping', {}, 10)),
    );
    assert.equal(badHost.status, 403);

    // 2. Non-JSON Content-Type returns 415
    const badCt = await rawPost(
      loopbackPort,
      '/mcp',
      { 'Content-Type': 'text/plain', Authorization: `Bearer ${API_KEY}` },
      JSON.stringify(rpc('ping', {}, 11)),
    );
    assert.equal(badCt.status, 415);

    // 3. Project confinement rejects outside projectDir
    const outside = makeTempDir('docguard-mcphttp-out-');
    try {
      const confined = await post(rpc('tools/call', { name: 'docguard_search_docs', arguments: { query: 'x', projectDir: outside } }, 12));
      const confinedBody = await confined.json();
      assert.equal(confinedBody.result.isError, true, 'HTTP MCP must reject projectDir outside served dir');
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }

    // 4. Wildcard bind (0.0.0.0) with API key accepts localhost and DNS Host headers
    const wildProc = spawn('node', [CLI, 'mcp', '--transport', 'http', '--host', '0.0.0.0', '--port', '0', '--api-key', API_KEY, '--dir', dir], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const wildPort = await new Promise((resolvePort, rejectPort) => {
        let buf = '';
        const t = setTimeout(() => rejectPort(new Error(`wildcard server did not start: ${buf}`)), 15000);
        wildProc.stderr.on('data', (c) => {
          buf += c;
          const m = buf.match(/http:\/\/0\.0\.0\.0:(\d+)\//);
          if (m) { clearTimeout(t); resolvePort(Number(m[1])); }
        });
        wildProc.on('exit', (code) => rejectPort(new Error(`wildcard server exited early (${code}): ${buf}`)));
      });
      for (const hdrHost of [`localhost:${wildPort}`, `docguard.internal:${wildPort}`]) {
        const res = await rawPost(
          wildPort,
          '/mcp',
          { Host: hdrHost, 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
          JSON.stringify(rpc('ping', {}, 13)),
        );
        assert.equal(res.status, 200, `wildcard bind with API key must accept Host: ${hdrHost}`);
      }
      const noAuth = await rawPost(
        wildPort,
        '/mcp',
        { Host: `localhost:${wildPort}`, 'Content-Type': 'application/json' },
        JSON.stringify(rpc('ping', {}, 14)),
      );
      assert.equal(noAuth.status, 401);
    } finally {
      wildProc.kill();
    }

    // 5. Explicit --allowed-hosts restricts Host header matching to the allowlist
    const allowProc = spawn('node', [CLI, 'mcp', '--transport', 'http', '--host', '127.0.0.1', '--port', '0', '--allowed-hosts', 'proxy.example,api.internal', '--api-key', API_KEY, '--dir', dir], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const allowPort = await new Promise((resolvePort, rejectPort) => {
        let buf = '';
        const t = setTimeout(() => rejectPort(new Error(`allowlist server did not start: ${buf}`)), 15000);
        allowProc.stderr.on('data', (c) => {
          buf += c;
          const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
          if (m) { clearTimeout(t); resolvePort(Number(m[1])); }
        });
        allowProc.on('exit', (code) => rejectPort(new Error(`allowlist server exited early (${code}): ${buf}`)));
      });
      const ok = await rawPost(
        allowPort,
        '/mcp',
        { Host: 'proxy.example:443', 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
        JSON.stringify(rpc('ping', {}, 15)),
      );
      assert.equal(ok.status, 200);
      const denied = await rawPost(
        allowPort,
        '/mcp',
        { Host: 'other.example', 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
        JSON.stringify(rpc('ping', {}, 16)),
      );
      assert.equal(denied.status, 403);
    } finally {
      allowProc.kill();
    }
  });

  it('binds --host ::1 and --host [::1] without an API key, accepts IPv6 Host headers, and rejects foreign Hosts', async (t) => {
    for (const bindArg of ['::1', '[::1]']) {
      const ipv6Proc = spawn('node', [CLI, 'mcp', '--transport', 'http', '--host', bindArg, '--port', '0', '--dir', dir], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DOCGUARD_API_KEY: '' },
      });
      t.after(() => { try { ipv6Proc.kill(); } catch {} });

      const port = await new Promise((resolvePort, rejectPort) => {
        let buf = '';
        const timer = setTimeout(() => rejectPort(new Error(`IPv6 server (${bindArg}) timeout: ${buf}`)), 15000);
        ipv6Proc.stderr.on('data', (c) => {
          buf += c;
          const m = buf.match(/http:\/\/\[?::1\]?:(\d+)\//);
          if (m) { clearTimeout(timer); resolvePort(Number(m[1])); }
        });
        ipv6Proc.on('exit', (code) => rejectPort(new Error(`IPv6 server (${bindArg}) exited early (${code}): ${buf}`)));
      });

      const rawV6 = (headers, body) => new Promise((resolveReq, rejectReq) => {
        const req = httpRequest({ hostname: '::1', port, path: '/mcp', method: 'POST', headers }, (res) => {
          let data = '';
          res.on('data', chunk => { data += chunk; });
          res.on('end', () => resolveReq({ status: res.statusCode, body: data }));
        });
        req.on('error', rejectReq);
        req.end(body);
      });

      const body = JSON.stringify(rpc('ping', {}, 21));
      const okBracket = await rawV6({ Host: `[::1]:${port}`, 'Content-Type': 'application/json' }, body);
      assert.equal(okBracket.status, 200, `[::1]:${port} Host header must be accepted on ${bindArg}`);
      const okBare = await rawV6({ Host: '::1', 'Content-Type': 'application/json' }, body);
      assert.equal(okBare.status, 200, `bare ::1 Host header must be accepted on ${bindArg}`);
      const okMappedClean = await rawV6({ Host: '::ffff:127.0.0.1', 'Content-Type': 'application/json' }, body);
      assert.equal(okMappedClean.status, 200, '::ffff:127.0.0.1 Host header must be accepted as loopback');
      const okV4Sub = await rawV6({ Host: `127.0.0.2:${port}`, 'Content-Type': 'application/json' }, body);
      assert.equal(okV4Sub.status, 200, '127.0.0.2 (127.0.0.0/8) Host header must be accepted as loopback');

      const badForeign = await rawV6({ Host: 'evil.example:8585', 'Content-Type': 'application/json' }, body);
      assert.equal(badForeign.status, 403, 'foreign Host must still be rejected with 403 on loopback without API key');
      ipv6Proc.kill();
    }
  });
});
