// Gemeinsamer Haushalt: zwei Personen, zweites Gerät, Fremde. Aufruf: node tests/household.js <Ordner mit index.html> [Ordner für Screenshots]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { createMock } = require('./mock-supabase');
const APP = path.resolve(process.argv[2] || '.'), SHOTS = process.argv[3] ? path.resolve(process.argv[3]) : null;
const U = n => '00000000-0000-4000-8000-00000000000' + n;
const users = [1, 2, 3].map(n => ({ email: 'p' + n + '@example.com', password: 'login-' + n, id: U(n) }));
let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };
const norm = s => (s || '').replace(/\u00a0/g, ' ');
const today = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();

async function device(browser, mock, u, first, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, colorScheme: opts.dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  await mock.attach(ctx);
  await ctx.route('http://localhost:8300/**', r => {
    const f = path.join(APP, new URL(r.request().url()).pathname.slice(1) || 'index.html');
    return fs.existsSync(f) ? r.fulfill({ contentType: f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
  });
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', e => p.errors.push(String(e)));
  await p.goto('http://localhost:8300/');
  await p.fill('input[type=email]', users[u].email); await p.fill('input[type=password]', users[u].password); await p.click('button[type=submit]');
  await p.waitForSelector(first ? 'text=Verschlüsselungspasswort festlegen' : 'h2:has-text("Entsperren")');
  for (const f of await p.locator('input[type=password]').all()) await f.fill('geheimes-passwort-' + u);
  await p.click('button[type=submit]');
  await p.waitForSelector('nav:not([hidden])');
  await settle(p);
  return p;
}
const settle = p => p.waitForFunction(() => /^Synchronisiert ✓/.test(document.getElementById('sync').textContent), null, { timeout: 15000 });
const poke = async p => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500); await settle(p); };
const push = async p => { await p.waitForTimeout(50); await poke(p); };
const tab = (p, t) => p.click('nav button[data-tab="' + t + '"]');
const dlg = async (p, btn, val) => { const d = p.locator('.dlg'); await d.waitFor(); if (val !== undefined) await d.locator('input,textarea').fill(val); await d.locator('button', { hasText: btn }).last().click(); await p.waitForTimeout(60); };
const seg = (p, t) => p.locator('.seg button', { hasText: t }).first().click();
async function book(p, amt, note, o = {}) {
  await tab(p, 'enter');
  if (o.shared) await seg(p, 'Gemeinsam');
  await p.fill('input.amount', amt);
  if (o.by) await p.selectOption('select[aria-label="Bezahlt von"]', { label: o.by });
  if (o.split) await p.selectOption('select[aria-label="Aufteilung"]', { label: o.split });
  if (o.cat) await p.selectOption('select[aria-label="Kategorie"]', { label: o.cat });
  await p.locator('.card input[maxlength="120"]').first().fill(note);
  await p.click('button.primary');
}
const report = async (p, scope) => { await tab(p, 'report'); await seg(p, scope); return norm(await p.locator('#main').textContent()); };
const settleText = async p => norm(await p.locator('#settle').textContent());

(async () => {
  const browser = await chromium.launch(), mock = createMock({ users });
  const [A, B] = await Promise.all([device(browser, mock, 0, true), device(browser, mock, 1, true, { dark: true })]);

  console.log('Randfälle');
  {
    const m2 = createMock({ users }), D = await device(browser, m2, 0, true);
    await D.context().route(/\/rest\/v1\/rpc\//, r => r.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST202","message":"no function"}' }));
    await tab(D, 'settings'); await D.click('button:has-text("Haushalt gründen")'); await dlg(D, 'Weiter', 'Anna');
    await D.locator('#toast', { hasText: 'Haushalts-Skript' }).waitFor({ timeout: 5000 });
    ok(await D.evaluate(() => !JSON.parse(localStorage['hb.state']).hh), 'fehlendes SQL-Skript: klarer Hinweis, sonst nichts verändert');
    await tab(D, 'wealth'); await D.fill('#svform input.amount', '50'); await D.click('#svform button.primary');
    await tab(D, 'settings'); await D.click('button[aria-label="Tagesgeld löschen"]'); await dlg(D, 'Weiter'); await dlg(D, 'Endgültig löschen');
    await push(D); await tab(D, 'wealth');
    const left = () => D.evaluate(() => { const s = JSON.parse(localStorage['hb.state']); return s.settings.savingsAccounts.length + '/' + s.savings.length; });
    const l1 = await left(); await D.reload(); await D.waitForSelector('nav:not([hidden])'); await push(D); await tab(D, 'wealth');
    ok(!D.errors.length && await D.locator('button', { hasText: 'Posten hinzufügen' }).count() === 1, 'letzter Posten gelöscht: Tab „Vermögen“ läuft weiter (' + l1 + ' → ' + await left() + ') ' + D.errors.join('|'));
    await D.screenshot({ path: (SHOTS || require('os').tmpdir()) + '/ohne-posten.png' });
  }

  console.log('Gründen und einladen');
  await book(A, '10', 'privat-A'); await book(B, '7', 'privat-B');
  ok(await A.locator('.seg:not(.need)').count() === 0, 'ohne Haushalt sieht alles aus wie bisher');
  await tab(A, 'settings'); await A.click('button:has-text("Haushalt gründen")'); await dlg(A, 'Weiter', 'Anna');
  await A.waitForSelector('button:has-text("Person einladen")'); await settle(A);
  await A.click('button:has-text("Person einladen")');
  const code = await A.locator('.dlg textarea').inputValue();
  await dlg(A, 'Schließen');
  ok(/^HB1\.[\w-]{70}$/.test(code), 'Einladungscode erstellt');
  await tab(B, 'settings');
  await B.click('button:has-text("Einladung annehmen")'); await dlg(B, 'Weiter', code.slice(0, -3));
  ok(await B.locator('#toast', { hasText: 'unvollständig' }).count() === 1, 'unvollständiger Code wird erkannt');
  await B.click('button:has-text("Einladung annehmen")'); await dlg(B, 'Weiter', 'Hier der Code: ' + code + ' \n'); await dlg(B, 'Weiter', 'Ben');
  await B.waitForSelector('text=Personen und Aufteilung'); await push(B); await push(A);
  ok(norm(await A.locator('#household').textContent()).includes('Ben'), 'Anna sieht Ben als Mitglied');
  const key = Buffer.from(code.slice(4), 'base64url').slice(16, 48);
  const sent = JSON.stringify(mock.rpcLog) + JSON.stringify([...mock.hh.shared.values()].map(m => [...m.values()]));
  ok(!sent.includes(key.toString('base64')) && !sent.includes(key.toString('base64url')) && !sent.includes(key.toString('hex')), 'Server bekommt den Haushaltsschlüssel nie zu sehen');

  console.log('Ausgaben');
  await book(A, '100', 'Einkauf', { shared: true });
  await book(A, '33,33', 'Kino', { shared: true, by: 'Ben' });
  await push(A); await push(B);
  await tab(B, 'enter');
  let t = norm(await B.locator('#main').textContent());
  ok(t.includes('Einkauf') && t.includes('Kino') && t.includes('von Anna bezahlt'), 'Ben sieht gemeinsame Ausgaben');
  ok(!t.includes('privat-A') && t.includes('privat-B'), 'Ben sieht Annas private Ausgabe nicht');
  t = await report(A, 'Alles');
  ok(t.includes('Ausgaben76,67 €') || t.includes('Ausgaben76,66 €'), 'Alles = privat + halber Anteil: ' + (t.match(/Ausgaben[\d.,]+ €/) || [])[0]);
  ok(t.includes('Zum Abgleich mit der Abrechnung · 2 Buchungen · gemeinsame Ausgaben in voller Höhe') && /Kreditkarte · [^€]*110,00 €/.test(t), 'Kreditkarte zählt den vollen Betrag (110 €)');
  ok((await report(A, 'Meine')).includes('Ausgaben10,00 €'), 'Meine = nur privat (10 €)');
  t = await report(A, 'Gemeinsam');
  ok(t.includes('Gemeinsam133,33 €') && t.includes('Von dir bezahlt100,00 €') && !t.includes('privat-A'), 'Gemeinsam = volle Höhe (133,33 €)');
  const sa = await settleText(A); await report(B, 'Gemeinsam'); const sb = await settleText(B);
  const amt = s => (s.match(/([\d,]+) €/) || [])[1];
  ok(sa.includes('Ben schuldet dir') && sb.includes('Du schuldest Anna') && amt(sa) === amt(sb) && /^33,3[34]$/.test(amt(sa)), 'Abrechnung auf beiden Seiten gleich: ' + amt(sa) + ' €');
  await book(B, '20', 'nur Ben', { shared: true, split: 'Nur für dich' }); await push(B); await report(B, 'Gemeinsam');
  ok(amt(await settleText(B)) === amt(sb), '„Nur für dich“ ändert die Abrechnung nicht');

  console.log('Bearbeiten, verschieben, Aufteilung');
  await tab(A, 'enter'); await A.click('button.entry:has-text("privat-A")'); await seg(A, 'Gemeinsam'); await A.click('button.primary');
  await push(A); await push(B); await tab(B, 'enter');
  ok(await B.locator('button.entry', { hasText: 'privat-A' }).count() === 1 && await A.locator('button.entry', { hasText: 'privat-A' }).count() === 1, 'private Ausgabe nachträglich geteilt, nicht doppelt');
  await B.click('button.entry:has-text("Einkauf")'); await seg(B, 'Nur ich'); await B.click('button.primary');
  ok(await B.locator('#toast', { hasText: 'jemand anderes bezahlt' }).count() === 1, 'fremde Zahlung kann nicht privat werden');
  await B.click('button:has-text("Abbrechen")');
  await tab(A, 'settings');
  await A.fill('input[aria-label="Anteil von Anna in Prozent"]', '60'); await A.click('button:has-text("Aufteilung speichern")');
  ok(await A.locator('#toast', { hasText: '100 %' }).count() === 1, 'Aufteilung muss 100 % ergeben');
  await A.fill('input[aria-label="Anteil von Anna in Prozent"]', '70'); await A.fill('input[aria-label="Anteil von Ben in Prozent"]', '30'); await A.click('button:has-text("Aufteilung speichern")');
  await book(A, '200', 'Möbel', { shared: true });
  ok(norm(await A.locator('button.entry', { hasText: 'Möbel' }).textContent()).includes('dein Anteil 140,00 €'), '70/30 gilt für neue Ausgaben');
  ok(norm(await A.locator('button.entry', { hasText: 'Einkauf' }).textContent()).includes('dein Anteil 50,00 €'), 'alte Ausgabe behält 50/50');

  console.log('Gemeinsame Fixkosten');
  await tab(A, 'budget'); await A.locator('#fixform .seg button', { hasText: 'Gemeinsam' }).click();
  await A.fill('input[aria-label="Bezeichnung"]', 'Miete'); await A.fill('input[aria-label="Betrag pro Buchung in Euro"]', '1000');
  await A.fill('input[aria-label="Erste Buchung am"]', today); await A.click('button:has-text("Fixkosten hinzufügen")');
  await push(A); await push(B); await push(A);
  await tab(B, 'enter');
  ok(await B.locator('button.entry', { hasText: 'Miete' }).count() === 1 && await A.evaluate(() => JSON.parse(localStorage['hb.hhstate']).entries.filter(e => e.note === 'Miete').length) === 1, 'Miete einmal gebucht, bei beiden sichtbar');
  await tab(B, 'budget');
  ok(norm(await B.locator('#main').textContent()).includes('Durchschnitt pro Monat (dein Anteil): 300,00 €'), 'Ben zählt nur seine 30 % (300 €)');

  // Anna ist weg und ihr Gerät hat nur ein automatisches Häkchen gesetzt; Ben ändert bzw. löscht inzwischen
  const away = async fn => {
    await A.goto('http://localhost:8300/leer');
    await A.evaluate(() => { const l = JSON.parse(localStorage['hb.hhstate']); l.fixed.forEach(f => { f.done['2025-01-01'] = true; }); localStorage['hb.hhstate'] = JSON.stringify(l); });
    await fn(); await push(B);
    await A.goto('http://localhost:8300/'); await A.waitForSelector('nav:not([hidden])'); await push(A); await push(B);
  };
  const fix = p => p.evaluate(() => JSON.parse(localStorage['hb.hhstate']).fixed);
  await away(async () => { await tab(B, 'budget'); await B.click('button.entry:has-text("Miete")'); await B.fill('input[aria-label="Betrag pro Buchung in Euro"]', '1100'); await B.click('button:has-text("Änderungen speichern"),button.primary:has-text("Speichern")'); await dlg(B, 'Nein, nur künftige'); });
  let [fa, fb] = [await fix(A), await fix(B)];
  ok(fa[0].amount === 110000 && fb[0].amount === 110000 && fb[0].done['2025-01-01'], 'neuer Mietbetrag wird nicht durch ein veraltetes Gerät überschrieben');
  await away(async () => { await tab(B, 'budget'); await B.click('button.entry:has-text("Miete")'); await B.locator('button.danger', { hasText: 'Löschen' }).first().click(); await dlg(B, 'Löschen'); });
  [fa, fb] = [await fix(A), await fix(B)];
  ok(!fa.length && !fb.length, 'gelöschte Fixkosten kommen nicht zurück');

  console.log('Ausgleich und zweites Gerät');
  await report(B, 'Gemeinsam');
  await B.locator('#settle button', { hasText: 'Ausgleich eintragen' }).click(); await dlg(B, 'Eintragen'); await push(B); await push(A); await report(A, 'Gemeinsam');
  ok((await settleText(A)).includes('Alles ausgeglichen'), 'nach Ausgleich ist alles auf 0');
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await book(A, '48,50', 'Wocheneinkauf', { shared: true }); await push(A);
    await report(A, 'Alles'); await A.screenshot({ path: SHOTS + '/hh-alles.png', fullPage: true });
    await report(A, 'Gemeinsam'); await A.screenshot({ path: SHOTS + '/hh-gemeinsam.png', fullPage: true });
    await tab(A, 'enter'); await seg(A, 'Gemeinsam'); await A.screenshot({ path: SHOTS + '/hh-eintragen.png', fullPage: true });
    await tab(A, 'settings'); await A.screenshot({ path: SHOTS + '/hh-einstellungen.png' });
    await push(B); await report(B, 'Gemeinsam'); await B.screenshot({ path: SHOTS + '/hh-dunkel.png' });
    for (const p of [A, B]) for (const x of ['enter', 'report', 'budget', 'wealth', 'settings']) { await tab(p, x); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) ok(false, 'waagrechtes Scrollen in ' + x); }
  }
  const A2 = await device(browser, mock, 0, false);
  await poke(A2); await tab(A2, 'enter');
  ok(await A2.locator('button.entry', { hasText: 'Möbel' }).count() === 1, 'Annas zweites Gerät hat den Haushalt ohne neue Einladung');
  const exp = await A2.evaluate(async () => { document.querySelector('nav button[data-tab="settings"]').click(); [...document.querySelectorAll('button')].find(b => b.textContent === 'Kopieren').click(); await new Promise(r => setTimeout(r, 300)); return navigator.clipboard.readText(); });
  ok(exp.includes('Möbel') && !exp.includes(key.toString('base64')), 'Sicherung enthält Gemeinsames, aber nicht den Schlüssel');
  await A2.evaluate(() => { const l = JSON.parse(localStorage['hb.hhstate']); window.__n = l.entries.length; });
  await tab(A2, 'enter'); await A2.click('button.entry:has-text("Möbel")'); await A2.click('button:has-text("Löschen")'); await dlg(A2, 'Löschen');
  await tab(A2, 'settings'); await A2.click('button:has-text("Text einfügen")'); await dlg(A2, 'Importieren', exp); await dlg(A2, 'Ersetzen'); await dlg(A2, 'Hinzufügen');
  await tab(A2, 'enter');
  ok(await A2.locator('button.entry', { hasText: 'Möbel' }).count() === 1 && await A2.evaluate(() => !!JSON.parse(localStorage['hb.state']).hh), 'Import: Haushalt bleibt, fehlender gemeinsamer Eintrag kommt zurück');
  await push(A2);

  console.log('Fremde und böswillige Inhalte');
  const C = await device(browser, mock, 2, true);
  await tab(C, 'settings'); await C.click('button:has-text("Einladung annehmen")'); await dlg(C, 'Weiter', code); await dlg(C, 'Weiter', 'Eva');
  await C.waitForTimeout(400);
  ok(await C.locator('#toast', { hasText: 'schon benutzt' }).count() === 1, 'benutzter Code funktioniert nicht noch einmal');
  await push(B);
  await B.evaluate(uid => {   // Ben schiebt kaputte und gefährliche Einträge unter
    const s = JSON.parse(localStorage['hb.hhstate']);
    const e = { amount: 100, categoryId: 'x', paymentId: '', date: '2026-01-01', by: uid, split: { [uid]: 1 } };
    s.entries.push({ ...e, id: 'evil1', note: '<img src=x onerror="window.__x=1">', date: new Date().toISOString().slice(0, 10) }, { ...e, id: '__proto__', note: 'p' }, { ...e, id: 'evil2', amount: -5, note: 'neg' }, { ...e, id: 'evil3', date: '2026-99-99', note: 'dat' });
    localStorage['hb.hhstate'] = JSON.stringify(s);
  }, U(2));
  await B.reload(); await B.waitForSelector('nav:not([hidden])'); await push(B); await push(A); await tab(A, 'enter');
  ok(await A.evaluate(() => !window.__x && !document.querySelector('#main img')) && await A.locator('button.entry', { hasText: '<img' }).count() === 1, 'HTML eines Mitglieds bleibt Text');
  ok(await A.evaluate(() => JSON.parse(localStorage['hb.hhstate']).entries.every(e => e.amount > 0 && e.id !== '__proto__' && e.date !== '2026-99-99')), 'ungültige Einträge werden verworfen');

  console.log('Entfernen und verlassen');
  await tab(A, 'settings'); await A.locator('#household .grp', { hasText: 'Ben' }).locator('button').click(); await dlg(A, 'Entfernen'); await push(A);
  await poke(B);
  ok(await B.locator('#banner', { hasText: 'nicht mehr zum gemeinsamen Haushalt' }).count() === 1, 'Ben wird informiert');
  await tab(B, 'settings'); await B.locator('#household button', { hasText: 'Entfernen' }).click(); await dlg(B, 'Entfernen'); await dlg(B, 'Behalten'); await push(B);
  await tab(B, 'enter'); t = norm(await B.locator('#main').textContent());
  ok(t.includes('Einkauf (gemeinsam)') && t.includes('50,00 €') && await B.evaluate(() => !localStorage['hb.hhstate']), 'Ben behält seinen Anteil privat, gemeinsame Daten sind weg');
  await book(A, '5', 'allein', { shared: true }); await push(A);
  await tab(A, 'settings'); await A.click('button:has-text("Haushalt auflösen")'); await dlg(A, 'Weiter'); await dlg(A, 'Behalten'); await dlg(A, 'Endgültig auflösen');
  await A.waitForSelector('button:has-text("Haushalt gründen")', { timeout: 8000 }); await push(A);
  ok(mock.hh.households.size === 0 && mock.hh.shared.size === 0, 'aufgelöst: nichts mehr auf dem Server');
  await poke(A2);
  ok(await A2.evaluate(() => !JSON.parse(localStorage['hb.state']).hh), 'auch auf Annas zweitem Gerät weg');
  await tab(A, 'enter');
  ok(norm(await A.locator('#main').textContent()).includes('Möbel (gemeinsam)'), 'Annas Anteil bleibt privat erhalten');
  ok([A, A2, B, C].every(p => !p.errors.length), 'keine JS-Fehler ' + [A, A2, B, C].flatMap(p => p.errors).join(' | '));
  await browser.close();
  console.log(failed ? '\n' + failed + ' Prüfung(en) fehlgeschlagen' : '\nAlle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
