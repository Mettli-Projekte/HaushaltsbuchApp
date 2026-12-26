// Notwendig/Spaß: Vorauswahl, Auswertung, Fixkosten, Haushalt, Update der alten Version.
// Aufruf: node tests/need.js <Ordner mit index.html> <alte index.html> [Ordner für Screenshots]
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { createMock } = require('./mock-supabase');
const APP = path.resolve(process.argv[2] || '.'), OLD = process.argv[3], SHOTS = process.argv[4] ? path.resolve(process.argv[4]) : null;
const users = [1, 2].map(n => ({ email: 'p' + n + '@example.com', password: 'login-' + n, id: '00000000-0000-4000-8000-00000000000' + n }));
let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) failed++; };
const norm = s => (s || '').replace(/\u00a0/g, ' ');
const n2 = n => String(n).padStart(2, '0'), D = new Date(), today = D.getFullYear() + '-' + n2(D.getMonth() + 1) + '-' + n2(D.getDate());
const settle = p => p.waitForFunction(() => /^Synchronisiert ✓/.test(document.getElementById('sync').textContent), null, { timeout: 15000 });
const push = async p => { await p.waitForTimeout(50); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(500); await settle(p); };
const tab = (p, t) => p.click('nav button[data-tab="' + t + '"]');
const dlg = async (p, btn, val) => { const d = p.locator('.dlg'); await d.waitFor(); if (val !== undefined) await d.locator('input,textarea').fill(val); await d.locator('button', { hasText: btn }).last().click(); await p.waitForTimeout(60); };
const pressed = p => p.locator('.seg.need button[aria-pressed=true]').first().textContent();
const state = (p, k = 'state') => p.evaluate(k => JSON.parse(localStorage['hb.' + k]), k);
const card = async p => norm(await p.locator('#needcard').textContent());

const sums = async p => (await p.locator('#needcard summary').allTextContents()).map(norm).join(' | ');

async function device(browser, mock, u, first, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, colorScheme: o.dark ? 'dark' : 'light' });
  await mock.attach(ctx);
  const p = await ctx.newPage();
  p.file = o.old ? OLD : path.join(APP, 'index.html'); p.errors = [];
  p.on('pageerror', e => p.errors.push(String(e)));
  await ctx.route('http://localhost:8300/**', r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(p.file) }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://localhost:8300/');
  await p.fill('input[type=email]', users[u].email); await p.fill('input[type=password]', users[u].password); await p.click('button[type=submit]');
  await p.waitForSelector(first ? 'text=Verschlüsselungspasswort festlegen' : 'h2:has-text("Entsperren")');
  for (const f of await p.locator('input[type=password]').all()) await f.fill('geheimes-passwort-' + u);
  await p.click('button[type=submit]'); await p.waitForSelector('nav:not([hidden])'); await settle(p);
  return p;
}
async function book(p, amt, cat, o = {}) {
  await tab(p, 'enter');
  if (o.shared) await p.locator('.seg button', { hasText: 'Gemeinsam' }).first().click();
  await p.fill('input.amount', amt);
  await p.selectOption('select[aria-label="Kategorie"]', { label: cat });
  if (o.need) await p.locator('.seg.need button', { hasText: o.need }).click();
  if (o.note) await p.locator('input[maxlength="120"]').fill(o.note);
  await p.click('button.primary');
}

(async () => {
  const browser = await chromium.launch(), mock = createMock({ users });
  const A = await device(browser, mock, 0, true, { old: true });
  // Mit der alten Version: Einträge und Haushalt anlegen
  await book(A, '60', 'Lebensmittel', { note: 'alt-Einkauf' }); await book(A, '40', 'Freizeit', { note: 'alt-Kino' });
  await tab(A, 'settings'); await A.click('button:has-text("Haushalt gründen")'); await dlg(A, 'Weiter', 'Anna'); await A.waitForSelector('button:has-text("Person einladen")'); await push(A);
  const before = await state(A);

  console.log('Update der alten Version');
  A.file = path.join(APP, 'index.html');
  await A.reload(); await A.waitForSelector('nav:not([hidden])'); await push(A);
  const after = await state(A);
  const flat = es => es.map(x => JSON.stringify(Object.entries(x).sort())).sort().join('\n');
  if (flat(after.entries) !== flat(before.entries)) console.log(flat(before.entries) + '\n--\n' + flat(after.entries));
  ok(flat(after.entries) === flat(before.entries) && after.settings.expenseCategories.length === 8, 'bisherige Einträge unverändert');
  await tab(A, 'report');
  let t = await card(A);
  ok(/Notwendig60,00 €60 %/.test(t) && /Spaß \(verzichtbar\)40,00 €40 %/.test(t), 'alte Einträge sind sofort nach Kategorie eingeordnet');

  console.log('Eintragen');
  await tab(A, 'enter');
  await A.selectOption('select[aria-label="Kategorie"]', { label: 'Lebensmittel' }); const p1 = await pressed(A);
  await A.selectOption('select[aria-label="Kategorie"]', { label: 'Restaurant & Café' });
  ok(p1 === 'Notwendig' && await pressed(A) === 'Spaß', 'Knopf folgt der Kategorie');
  await book(A, '10', 'Lebensmittel', { need: 'Spaß', note: 'Chips' });
  let e = (await state(A)).entries.find(x => x.note === 'Chips');
  ok(e.need === 'fun' && norm(await A.locator('button.entry', { hasText: 'Chips' }).textContent()).includes('Spaß'), 'einzelne Ausgabe von Hand auf Spaß gesetzt');
  await tab(A, 'report'); t = await card(A);
  ok(/Notwendig60,00 €/.test(t) && /50,00 €45 % der Ausgaben/.test(t) && t.includes('Freizeit 40,00 €, Lebensmittel 10,00 €'), 'Auswertung rechnet mit (50 € Spaß), größte Kategorien genannt');
  await A.locator('#needcard summary', { hasText: 'Spaß' }).click(); await A.waitForTimeout(100);
  ok(await A.locator('#needcard button.entry').count() === 2, 'Spaß aufklappbar mit einzelnen Ausgaben');
  await A.locator('#needcard button.entry', { hasText: 'Chips' }).click();
  ok(await pressed(A) === 'Spaß', 'beim Bearbeiten ist die Wahl erhalten');
  await A.locator('.seg.need button', { hasText: 'Notwendig' }).click(); await A.click('button.primary');
  ok(!('need' in (await state(A)).entries.find(x => x.note === 'Chips')), 'zurück auf Notwendig');

  console.log('Fixkosten und Einstellungen');
  await tab(A, 'budget');
  await A.fill('input[aria-label="Bezeichnung"]', 'Streaming'); await A.fill('input[aria-label="Betrag pro Buchung in Euro"]', '15'); await A.fill('input[aria-label="Erste Buchung am"]', today);
  await A.selectOption('#fixform select[aria-label="Kategorie"]', { label: 'Versicherungen' }); await A.locator('#fixform .seg.need button', { hasText: 'Spaß' }).click();
  await A.click('button:has-text("Fixkosten hinzufügen")');
  ok((await state(A)).entries.find(x => x.note === 'Streaming').need === 'fun', 'Fixkosten geben ihre Einordnung an die Buchung weiter');
  await tab(A, 'settings');
  await A.selectOption('select[aria-label="Notwendig, Spaß oder Sparen: Freizeit"] >> nth=-1', 'need');
  await tab(A, 'report'); t = await card(A);
  ok(/Spaß \(verzichtbar\)15,00 €/.test(t), 'Kategorie umgestellt: alle ihre Ausgaben zählen neu');
  await tab(A, 'settings'); await A.selectOption('select[aria-label="Notwendig, Spaß oder Sparen: Freizeit"] >> nth=-1', 'fun');
  await A.locator('.seg button, .card').first().waitFor();

  console.log('Sparen als dritter Teil');
  await tab(A, 'report'); const c0 = await card(A);
  await book(A, '125', 'Sparen', { note: 'ETF' });
  await tab(A, 'enter'); await A.selectOption('select[aria-label="Kategorie"]', { label: 'Sparen' });
  ok(await pressed(A) === 'Sparen' && !('need' in (await state(A)).entries.find(x => x.note === 'ETF')), 'Kategorie der Gruppe Sparen wählt „Sparen“ vor');
  await tab(A, 'report'); t = await card(A);
  ok(!c0.includes('Sparen') && /Notwendig70,00 €/.test(t) && /Spaß \(verzichtbar\)55,00 €/.test(t) && /Sparen125,00 €50 %/.test(t), 'Sparen steht getrennt und zählt nicht als notwendig; ohne Sparen keine leere Zeile');
  const pc = [...t.matchAll(/(\d+) % der Ausgaben/g)].map(x => +x[1]);
  ok(pc.length === 3 && pc.reduce((a, b) => a + b) === 100, 'Prozente ergeben 100: ' + pc.join(' + '));
  await tab(A, 'settings'); const g = A.locator('select[aria-label="Gruppe von Gesundheit"]').last(), sel = A.locator('select[aria-label="Notwendig, Spaß oder Sparen: Gesundheit"]').last();
  await g.selectOption('Sparen'); const v1 = await sel.inputValue(); await g.selectOption('Variabel');
  ok(v1 === 'save' && await sel.inputValue() === 'need', 'Einordnung folgt der Gruppe der Kategorie');

  console.log('Haushalt und zweites Gerät');
  await A.click('button:has-text("Person einladen")'); const code = await A.locator('.dlg textarea').inputValue(); await dlg(A, 'Schließen');
  const B = await device(browser, mock, 1, true, { dark: true });
  await tab(B, 'settings'); await B.click('button:has-text("Einladung annehmen")'); await dlg(B, 'Weiter', code); await dlg(B, 'Weiter', 'Ben'); await B.waitForSelector('text=Personen und Aufteilung');
  await push(B); await push(A);
  await book(A, '80', 'Lebensmittel', { shared: true, need: 'Spaß', note: 'Feier' }); await book(A, '100', 'Lebensmittel', { shared: true, note: 'Wocheneinkauf' });
  await push(A); await push(B); await tab(B, 'report'); t = await card(B);
  ok(/Notwendig50,00 €/.test(t) && /Spaß \(verzichtbar\)40,00 €/.test(t), 'Ben sieht die Einordnung mit seinem Anteil');
  await B.locator('.seg3 button', { hasText: 'Gemeinsam' }).click(); t = await card(B);
  ok(/Notwendig100,00 €/.test(t) && /80,00 €/.test(t), 'Gemeinsam: volle Beträge');
  const A2 = await device(browser, mock, 0, false); await push(A2); await tab(A2, 'report'); await tab(A, 'report');
  const ca = await sums(A), cb = await sums(A2);
  if (ca !== cb) console.log(ca + '\n--\n' + cb);
  ok(ca.length > 40 && ca === cb, 'zweites Gerät zeigt dasselbe');
  await A.locator('.seg button', { hasText: 'Jahr' }).first().click(); t = await card(A);
  const main = norm(await A.locator('#main').textContent());
  ok(/pro Monat/.test(t) && main.includes('davon Spaß 95,00 €'), 'Jahresübersicht mit Spaß je Monat');
  const O = await device(browser, mock, 0, false, { old: true }).catch(() => null);
  ok(!O || (await state(O).catch(() => null)) === null || !(await O.evaluate(() => /^Synchronisiert/.test(document.getElementById('sync').textContent))), 'Gerät mit alter Version gleicht nicht ab, sondern bittet um Neuladen');

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await A.waitForTimeout(3500); await A.screenshot({ path: SHOTS + '/need-jahr.png', fullPage: true });
    await A.locator('.seg button', { hasText: 'Monat' }).first().click(); await A.locator('#needcard').screenshot({ path: SHOTS + '/need-karte.png' });
    await tab(A, 'enter'); await A.screenshot({ path: SHOTS + '/need-eintragen.png' });
    await tab(A, 'settings'); await A.locator('.card', { hasText: 'Gemeinsame Kategorien' }).screenshot({ path: SHOTS + '/need-kategorien.png' });
    await B.waitForTimeout(100); await B.locator('#needcard').screenshot({ path: SHOTS + '/need-karte-dunkel.png' });
    for (const x of ['enter', 'report', 'budget', 'settings']) { await tab(A, x); ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'kein waagrechtes Scrollen: ' + x); }
  }
  ok([A, A2, B].every(p => !p.errors.length), 'keine JS-Fehler ' + [A, A2, B].flatMap(p => p.errors).join(' | '));
  await browser.close();
  console.log(failed ? '\n' + failed + ' Prüfung(en) fehlgeschlagen' : '\nAlle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
