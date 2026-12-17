// Nachgebautes Supabase (Auth + Tabelle items) für Browsertests.
// Wird per Playwright-Routing eingehängt, alle Geräte teilen sich denselben Speicher.
const SB_URL = 'https://ondctebdgckyhrvwwaxa.supabase.co';

function createMock({ email = 'test@example.com', password = 'login-pass', userId = 'u1' } = {}) {
  const rows = new Map();   // id -> { user_id, id, payload, deleted, updated_at }
  let lastMs = 0, micro = 0;
  const stamp = () => {
    const now = Date.now();
    if (now > lastMs) { lastMs = now; micro = 0; } else micro++;
    const iso = new Date(lastMs).toISOString();   // ...T..:..:..mmmZ
    return iso.slice(0, 23) + String(micro).padStart(3, '0') + '+00:00';
  };
  const tsKey = s => s.replace('+00:00', 'Z');
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: body === undefined ? '' : JSON.stringify(body) });

  async function handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    }
    if (url.pathname === '/auth/v1/token') {
      const body = JSON.parse(req.postData() || '{}');
      if (url.searchParams.get('grant_type') === 'password' && (body.email !== email || body.password !== password)) {
        return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
      }
      return json(route, 200, { access_token: 'tok-' + Date.now(), refresh_token: 'ref', expires_in: 3600, user: { id: userId, email } });
    }
    if (url.pathname === '/auth/v1/logout') return json(route, 204);
    if (url.pathname !== '/rest/v1/items') return json(route, 404, { message: 'not found' });

    if (req.method() === 'GET') {
      const p = url.searchParams;
      let list = [...rows.values()];
      const idf = p.get('id');
      if (idf && idf.startsWith('eq.')) list = list.filter(r => r.id === idf.slice(3));
      if (idf && idf.startsWith('neq.')) list = list.filter(r => r.id !== idf.slice(4));
      const up = p.get('updated_at');
      if (up && up.startsWith('gt.')) { const t = up.slice(3); list = list.filter(r => tsKey(r.updated_at) > tsKey(t.replace('Z', 'Z'))); }
      list.sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.id.localeCompare(b.id));
      const off = Number(p.get('offset') || 0), lim = Number(p.get('limit') || 1e9);
      list = list.slice(off, off + lim);
      const sel = (p.get('select') || '*').split(',');
      return json(route, 200, list.map(r => sel[0] === '*' ? r : Object.fromEntries(sel.map(k => [k, r[k]]))));
    }
    if (req.method() === 'POST') {
      const prefer = req.headers()['prefer'] || '';
      const ignore = prefer.includes('ignore-duplicates');
      JSON.parse(req.postData() || '[]').forEach(r => {
        if (ignore && rows.has(r.id)) return;
        rows.set(r.id, { user_id: r.user_id, id: r.id, payload: r.payload, deleted: !!r.deleted, updated_at: stamp() });
      });
      return json(route, 201);
    }
    return json(route, 405, { message: 'method' });
  }

  return {
    rows,
    attach: ctx => ctx.route(SB_URL + '/**', handle)
  };
}

module.exports = { createMock, SB_URL };
