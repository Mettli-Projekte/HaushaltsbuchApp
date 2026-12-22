// Nachgebautes Supabase (Auth + Tabelle items) für Browsertests.
// Wird per Playwright-Routing eingehängt, alle Geräte teilen sich denselben Speicher.
const SB_URL = 'https://ondctebdgckyhrvwwaxa.supabase.co';

const crypto = require('crypto');
// Haushaltsfunktionen verhalten sich wie supabase/haushalt.sql (das SQL selbst prüft tests/sql.sh)
function createMock({ email = 'test@example.com', password = 'login-pass', userId = '00000000-0000-4000-8000-000000000001', users } = {}) {
  users = users || [{ email, password, id: userId }];
  const rows = new Map();   // Zeilen des ersten Nutzers: id -> { user_id, id, payload, deleted, updated_at }
  const tables = new Map([[users[0].id, rows]]);
  const rowsOf = uid => { if (!tables.has(uid)) tables.set(uid, new Map()); return tables.get(uid); };
  const hh = { households: new Map(), members: new Map(), invites: new Map(), shared: new Map() };   // members: Person -> Haushalt
  const rpcLog = [];
  const err = m => { throw Object.assign(new Error(m), { rpc: true }); };
  const RPC = {
    hh_create(u) { if (hh.members.has(u)) err('already_member'); const id = crypto.randomUUID(); hh.households.set(id, { id, owner: u }); hh.members.set(u, id); hh.shared.set(id, new Map()); return id; },
    hh_invite(u, b) { const h = [...hh.households.values()].find(x => x.owner === u); if (!h) err('not_owner'); hh.invites.clear(); hh.invites.set(b.p_hash, { id: h.id }); return null; },
    hh_join(u, b) { if (hh.members.has(u)) err('already_member'); const k = crypto.createHash('sha256').update(b.p_token).digest('hex'), i = hh.invites.get(k); if (!i || i.used) err('invalid_invite'); i.used = true; hh.members.set(u, i.id); return i.id; },
    hh_leave(u) { const h = hh.members.get(u); hh.members.delete(u); const next = [...hh.members].find(([, x]) => x === h); if (!next) { hh.households.delete(h); hh.shared.delete(h); } else if (hh.households.get(h).owner === u) hh.households.get(h).owner = next[0]; return null; },
    hh_remove(u, b) { const h = [...hh.households.values()].find(x => x.owner === u); if (!h) err('not_owner'); if (hh.members.get(b.p_user) === h.id) hh.members.delete(b.p_user); return null; }
  };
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
      const pw = url.searchParams.get('grant_type') === 'password';
      const u = pw ? users.find(x => x.email === body.email && x.password === body.password) : users.find(x => 'ref-' + x.id === body.refresh_token);
      if (!u) {
        return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
      }
      return json(route, 200, { access_token: 'tok-' + u.id, refresh_token: 'ref-' + u.id, expires_in: 3600, user: { id: u.id, email: u.email } });
    }
    if (url.pathname === '/auth/v1/logout') return json(route, 204);
    const uid = (req.headers()['authorization'] || '').replace('Bearer tok-', '');
    if (!users.some(u => u.id === uid)) return json(route, 401, { message: 'JWT' });
    const name = url.pathname.replace('/rest/v1/', '');
    if (name.startsWith('rpc/') && RPC[name.slice(4)]) {
      const b = JSON.parse(req.postData() || '{}');
      rpcLog.push([name.slice(4), uid, b]);
      try { const v = RPC[name.slice(4)](uid, b); return v === null ? json(route, 204) : json(route, 200, v); }
      catch (e) { if (!e.rpc) throw e; return json(route, 400, { code: 'P0001', message: e.message }); }
    }
    const mine = hh.members.get(uid);
    if (name === 'households') return json(route, 200, [...hh.households.values()].filter(x => x.id === mine && url.searchParams.get('id') === 'eq.' + x.id));
    let store;
    if (name === 'items') store = rowsOf(uid);
    else if (name === 'shared_items') {
      if (req.method() === 'POST' && JSON.parse(req.postData()).some(r => r.household_id !== mine)) return json(route, 403, { code: '42501', message: 'row-level security' });
      store = mine && (req.method() === 'POST' || url.searchParams.get('household_id') === 'eq.' + mine) ? hh.shared.get(mine) : new Map();
    } else return json(route, 404, { code: 'PGRST205', message: 'not found' });

    if (req.method() === 'GET') {
      const p = url.searchParams;
      let list = [...store.values()];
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
        if (ignore && store.has(r.id)) return;
        store.set(r.id, { id: r.id, payload: r.payload, deleted: !!r.deleted, updated_at: stamp() });
      });
      return json(route, 201);
    }
    return json(route, 405, { message: 'method' });
  }

  return {
    rows, hh, rpcLog, rowsOf,
    attach: ctx => ctx.route(SB_URL + '/**', handle)
  };
}

module.exports = { createMock, SB_URL };
