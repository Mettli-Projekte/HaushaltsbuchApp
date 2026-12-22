// Browsertest der Haushaltsbuch-App mit nachgebautem Supabase und mehreren Geräten.
// Aufruf: node tests/run.js <Ordner mit index.html (gh-pages)> [alte index.html für den Versionstest] [Ordner für Screenshots]
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { createMock } = require('./mock-supabase');

const APP = path.resolve(process.argv[2] || '.');
const OLD = process.argv[3] ? path.resolve(process.argv[3]) : null;
const SHOTS = process.argv[4] ? path.resolve(process.argv[4]) : null;
const LOGIN = { email: 'test@example.com', password: 'login-pass' };
const ENC = 'verschluesselung-123';

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

// App-Dateien über Routing ausliefern (localhost gilt als sicherer Ursprung für WebCrypto)
function serve(ctx, port, dir, opts) {
  return ctx.route('http://localhost:' + port + '/**', route => {
    const p = new URL(route.request().url()).pathname.replace(/^\/+/, '') || 'index.html';
    const file = p === 'index.html' && opts.index ? opts.index : path.join(dir, p);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[path.extname(file)] || 'text/plain';
    return route.fulfill({ status: 200, contentType: type + '; charset=utf-8', body: fs.readFileSync(file) });
  });
}

async function device(browser, mock, port, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.width || 390, height: 800 }, colorScheme: opts.dark ? 'dark' : 'light' });
  await mock.attach(ctx);
  await serve(ctx, port, APP, opts);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto('http://localhost:' + port + '/');
  return { ctx, page, swap: idx => { opts.index = idx; } };
}

async function login(page, setup) {
  await page.fill('input[type=email]', LOGIN.email);
  await page.fill('input[type=password]', LOGIN.password);
  await page.click('button[type=submit]');
  if (setup) {
    await page.waitForSelector('text=Verschlüsselungspasswort festlegen');
    const pw = page.locator('input[type=password]');
    await pw.nth(0).fill(ENC); await pw.nth(1).fill(ENC);
  } else {
    await page.waitForSelector('text=Entsperren');
    await page.fill('input[type=password]', ENC);
  }
  await page.click('button[type=submit]');
  await page.waitForSelector('nav:not([hidden])');
  await synced(page);
}

const synced = page => page.waitForFunction(() => /Synchronisiert ✓/.test(document.getElementById('sync').textContent), null, { timeout: 20000 });
const tab = (page, name) => page.click('nav button[data-tab="' + name + '"]');
const syncNow = async page => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(600); };

async function svBook(page, type, amount, date, note) {
  await page.selectOption('select[aria-label="Art der Buchung"]', type);
  await page.fill('input.amount', amount);
  await page.fill('input[aria-label="Datum"]', date);
  if (note) await page.fill('input[aria-label="Notiz"]', note);
  await page.click('button.primary');
}
const bigText = page => page.locator('.big').first().textContent();

(async () => {
  const browser = await chromium.launch();
  const mock = createMock(LOGIN);
  const y = new Date().getFullYear();

  console.log('Gerät C (alte Version) legt Konto und eine Ausgabe an');
  let C = null;
  if (OLD) {
    C = await device(browser, mock, 8124, { index: OLD });
    await login(C.page, true);
    await C.page.fill('input.amount', '12,50');
    await C.page.click('button.primary');
    await synced(C.page);
    ok(true, 'alte Version eingerichtet');
  }

  console.log('Gerät A (neue Version)');
  const A = await device(browser, mock, 8123);
  await login(A.page, !OLD);
  await tab(A.page, 'enter');
  if (OLD) ok(await A.page.locator('button.entry').count() === 1, 'Ausgabe von Gerät C ist da');
  await tab(A.page, 'wealth');
  ok(await A.page.locator('h1').textContent() === 'Vermögen', 'Tab „Vermögen“ öffnet sich');
  ok((await bigText(A.page)).includes('0,00'), 'Startwert 0,00 €');
  await svBook(A.page, 'balance', '10.000,00', y + '-01-01', 'Startwert');
  await svBook(A.page, 'in', '500', y + '-03-01');
  await svBook(A.page, 'interest', '25,30', y + '-06-30');
  await svBook(A.page, 'out', '200', y + '-07-15', 'Urlaub');
  ok((await bigText(A.page)).includes('10.325,30'), 'Kontostand 10.325,30 € (' + (await bigText(A.page)).trim() + ')');
  ok(await A.page.locator('.card', { hasText: 'Buchungen ' + y }).locator('button.entry').count() === 4, '4 Buchungen in der Liste');
  ok(await A.page.locator('svg.chart').count() === 3, 'drei Diagramme sichtbar');
  // Abgleich mit dem Kontoauszug: Stand 10.330 → Abweichung +4,70
  await svBook(A.page, 'balance', '10.330,00', y + '-08-01', 'Kontoauszug');
  ok((await bigText(A.page)).includes('10.330,00'), 'Kontostand-Buchung setzt den Stand');
  ok(await A.page.locator('text=Abweichung +4,70').count() === 1, 'Abweichung wird angezeigt');

  console.log('Diagramm-Einstellungen');
  await A.page.selectOption('select[aria-label="Einteilung"]', 'quarter');
  ok(/Q\d \d\d/.test(await A.page.locator('svg.chart').first().textContent()), 'Quartale als Achsenbeschriftung');
  await A.page.selectOption('select[aria-label="Zeitraum"]', 'custom');
  await A.page.fill('input[aria-label="Von"]', y + '-02-01');
  await A.page.locator('input[aria-label="Von"]').dispatchEvent('change');
  await A.page.waitForTimeout(100);
  ok((await A.page.locator('.card p.sub', { hasText: ' bis ' }).first().textContent()).startsWith('01.01.' + y), 'eigener Zeitraum (ganze Quartale)');
  await A.page.click('.chips button:has-text("Haushalt")');
  ok(await A.page.locator('svg.chart').count() === 2, 'Haushalt-Diagramm ausblendbar');
  await A.page.selectOption('select[aria-label="Einteilung"]', 'month');
  // Antippen zeigt Werte
  const svg = A.page.locator('svg.chart').first();
  await svg.scrollIntoViewIfNeeded();
  const bb = await svg.boundingBox();
  await A.page.mouse.click(bb.x + bb.width * 0.3, bb.y + bb.height / 2);
  const info = await A.page.locator('.cinfo').first().textContent();
  ok(info.includes('Kontostand') && !info.startsWith('Dezember'), 'Werte nach Antippen: ' + info);
  await A.page.click('.chips button:has-text("Haushalt")');
  await A.page.selectOption('select[aria-label="Zeitraum"]', '12m');
  await synced(A.page);

  console.log('Gerät B (neue Version) sieht alles');
  const B = await device(browser, mock, 8125);
  await login(B.page, false);
  await tab(B.page, 'wealth');
  ok((await bigText(B.page)).includes('10.330,00'), 'Kontostand auf Gerät B gleich');
  // Bearbeiten auf B, Abgleich zu A
  await B.page.click('button.entry:has-text("Urlaub")');
  await B.page.fill('input.amount', '300');
  await B.page.click('button.primary');
  await synced(B.page);
  await syncNow(A.page); await synced(A.page);
  ok(await A.page.locator('text=−300,00 €').count() === 1, 'Änderung von B kommt auf A an');
  // Konto in den Einstellungen: zweites Konto
  // Weitere Posten direkt im Tab
  await tab(A.page, 'wealth');
  const addPost = async (name, kind, amt) => {
    await A.page.click('button:has-text("Posten hinzufügen")');
    await A.page.fill('input[aria-label="Name des Postens"]', name);
    await A.page.selectOption('select[aria-label="Art des Postens"]', kind);
    if (amt) await A.page.fill('input[aria-label="Aktueller Stand in Euro"]', amt);
    await A.page.click('#accform button.primary');
  };
  await addPost('Notgroschen', 'konto', '3.000');
  await addPost('ETF-Depot', 'depot', '1.000');
  ok((await bigText(A.page)).includes('14.330,00'), 'Notgroschen und Depot angelegt, Summe 14.330,00 €');
  await svBook(A.page, 'balance', '1.100', new Date().toISOString().slice(0, 10));
  const wc = (await A.page.locator('.card').first().textContent()).replace(/\u00a0/g, ' ');
  ok(wc.includes('+430,00 € seit Jahresbeginn'), 'Startwerte zählen nicht als Zuwachs (+430,00 €)');
  ok(wc.includes('Wertänderung Depot: +100,00 €'), 'Depot: Wertänderung +100,00 €');
  await A.page.click('button[aria-label="ETF-Depot bearbeiten"]');
  await A.page.fill('input[aria-label="Name des Postens"]', 'notgroschen');
  await A.page.click('#accform button.primary');
  ok(await A.page.locator('#toast', { hasText: 'gibt es schon' }).count() === 1, 'doppelter Name wird abgelehnt');
  await A.page.fill('input[aria-label="Name des Postens"]', 'Weltdepot');
  await A.page.click('#accform button.primary');
  await A.page.waitForTimeout(2000); await synced(A.page); await syncNow(B.page); await synced(B.page);
  ok(await B.page.locator('button[aria-label="Weltdepot bearbeiten"] small', { hasText: 'Depot' }).count() === 1, 'Posten, neuer Name und Art kommen auf Gerät B an');
  await tab(A.page, 'settings');
  const accCard = A.page.locator('.card', { hasText: 'Posten für „Vermögen“' });
  await accCard.locator('input').fill('Depot');
  await accCard.locator('button:has-text("Hinzufügen")').click();
  await tab(A.page, 'wealth');
  ok(await A.page.locator('select[aria-label="Konto"]').count() === 2, 'mit zwei Konten: Kontoauswahl in Formular und Diagramm');
  await A.page.selectOption('#svform select[aria-label="Konto"]', { label: 'Depot' });
  await svBook(A.page, 'balance', '5.000', y + '-02-01');
  ok((await bigText(A.page)).includes('19.430,00'), 'Summe beider Konten 19.430,00 €');
  await tab(A.page, 'settings');
  // Posten mit Buchungen: zwei Rückfragen, Abbrechen ändert nichts
  const d = A.page.locator('.dlg'), accs = () => A.page.evaluate(() => { const s = JSON.parse(localStorage['hb.state']); return s.settings.savingsAccounts.length + '/' + s.savings.length; });
  const before = await accs();
  const del = async (name, answers) => {
    await accCard.locator('button[aria-label="' + name + ' löschen"]').click();
    for (const b of answers) { await d.waitFor(); await d.locator('button', { hasText: b }).last().click(); await A.page.waitForTimeout(80); }
  };
  await accCard.locator('button[aria-label="Tagesgeld löschen"]').click();
  ok(/Buchung.*mitgelöscht/.test(await d.textContent()), 'Posten löschen: erste Rückfrage nennt die Buchungen');
  await d.locator('button', { hasText: 'Weiter' }).click(); await A.page.waitForTimeout(80);
  ok(/wirklich endgültig löschen/.test(await d.textContent()), 'zweite Rückfrage „wirklich endgültig löschen?“');
  await d.locator('button', { hasText: 'Abbrechen' }).click(); await A.page.waitForTimeout(80);
  ok(await accs() === before, 'Abbrechen bei der zweiten Rückfrage ändert nichts');
  await accCard.locator('input').fill('Probe'); await accCard.locator('button:has-text("Hinzufügen")').click();
  await tab(A.page, 'wealth');
  await A.page.selectOption('#svform select[aria-label="Konto"]', { label: 'Probe' });
  await svBook(A.page, 'balance', '77', y + '-02-01');
  await tab(A.page, 'settings'); await del('Probe', ['Weiter', 'Endgültig löschen']);
  ok(await accs() === before, 'Posten samt Buchung gelöscht, alles andere unverändert');
  await tab(A.page, 'wealth');
  await synced(A.page);

  console.log('Auswertung: geplante Fixkosten, Aufklapplisten, Jahresübersicht');
  {
    const P = A.page, d = new Date();
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    await tab(P, 'enter');
    await P.fill('input.amount', '40'); await P.fill('input[type=date]', d.toISOString().slice(0, 10)); await P.click('button.primary');
    if (d.getDate() < last) {
      await tab(P, 'budget');
      const incIn = P.locator('.inrow input[aria-label="Betrag in Euro"]').first();
      await incIn.fill('3000'); await incIn.dispatchEvent('change');
      await P.fill('input[aria-label="Bezeichnung"]', 'Strom');
      await P.fill('input[aria-label="Betrag pro Buchung in Euro"]', '100');
      await P.fill('input[aria-label="Erste Buchung am"]', d.toISOString().slice(0, 8) + String(last).padStart(2, '0'));
      await P.click('button:has-text("Fixkosten hinzufügen")');
      const nm = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      await P.fill('input[aria-label="Bezeichnung"]', 'Versicherung');
      await P.fill('input[aria-label="Betrag pro Buchung in Euro"]', '120');
      await P.selectOption('select[aria-label="Rhythmus"]', 'yearly');
      await P.fill('input[aria-label="Erste Buchung am"]', nm.getFullYear() + '-' + String(nm.getMonth() + 1).padStart(2, '0') + '-01');
      await P.click('button:has-text("Fixkosten hinzufügen")');
      const fxc = (await P.locator('.card', { hasText: 'Durchschnitt pro Monat' }).first().textContent()).replace(/\u00a0/g, ' ');
      ok(fxc.includes('Durchschnitt pro Monat: 110,00 €') && fxc.includes('(wie in der Auswertung): 100,00 €'), 'Budget zeigt Durchschnitt (110 €) und im Monat fällig (100 €)');
      await tab(P, 'report');
      const rc = (await P.locator('.card', { hasText: 'Fixkosten im Monat gesamt' }).textContent()).replace(/\u00a0/g, ' ');
      ok(rc.includes('Fixkosten im Monat gesamt100,00 €') && rc.includes('(wie unter „Budget“): 110,00 €'), 'Auswertung zeigt fällig (100 €) und Durchschnitt (110 €)');
      ok(/VersicherungØ 10,00 €jährlich am 01\.\d\d\. · in .*: 0,00 € · nächste Buchung am 01\./.test(rc), 'Aufschlüsselung nennt den noch nicht fälligen Posten');
      const top = (await P.locator('.card').first().textContent()).replace(/\u00a0/g, ' ');
      ok(top.includes('Inkl. noch geplanter Fixkosten') && top.includes('Geplante Fixkosten100,00 €'), 'Monatssumme inkl. geplanter Fixkosten: ' + top);
    } else console.log('  (Monatsende: Test für geplante Fixkosten übersprungen)');
    await tab(P, 'report');
    const dd = P.locator('details.dd', { hasText: 'Lebensmittel' }).last();
    await dd.locator('summary').click();
    await dd.locator('button.entry.mini').first().waitFor({ timeout: 3000 }).catch(() => {});
    ok(await dd.locator('button.entry.mini').count() >= 1, 'Kategorie aufklappbar mit einzelnen Ausgaben');
    const payDd = P.locator('.card', { hasText: 'Nach Zahlungsmittel' }).locator('details.dd').first();
    await payDd.locator('summary').click();
    await payDd.locator('button.entry.mini').first().waitFor({ timeout: 3000 }).catch(() => {});
    ok(await payDd.locator('button.entry.mini').count() >= 1, 'Zahlungsmittel aufklappbar');
    ok(await P.locator('.card', { hasText: 'Budget' }).locator('details.dd').count() >= 3, 'Budgetzeilen aufklappbar');
    await dd.locator('button.entry.mini').first().click();
    ok(await P.locator('h2:has-text("Eintrag bearbeiten")').count() === 1, 'Antippen öffnet die Ausgabe zum Bearbeiten');
    await P.click('button:has-text("Abbrechen")');
    await tab(P, 'report');
    await P.click('.seg button:has-text("Jahr")');
    ok(await P.locator('button.mrow').count() === 12, 'Jahresübersicht mit 12 Monaten');
    ok((await P.locator('.card').first().textContent()).includes('Jahr ' + d.getFullYear()), 'Jahreskennzahlen');
    await P.locator('button.mrow').nth(d.getMonth()).click();
    ok(await P.locator('.monthnav strong').first().textContent() === new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), 'Monat aus Jahresübersicht öffnet Monatsansicht');
    await synced(P);
  }

  if (C) {
    console.log('Alte Version auf Gerät C');
    await syncNow(C.page);
    const ver = f => Number((fs.readFileSync(f, 'utf8').match(/APP_VERSION = (\d+)/) || [])[1]);
    if (ver(OLD) < ver(path.join(APP, 'index.html'))) {
      await C.page.waitForSelector('text=neuere Version', { timeout: 10000 });
      ok(true, 'alte Version hört auf abzugleichen und bittet um Neuladen');
    } else {
      await synced(C.page);
      ok(true, 'gleiches Datenformat: alte Version gleicht weiter ab');
    }
    ok([...mock.rows.values()].every(r => !r.deleted), 'auf dem Server wurde nichts gelöscht');
    console.log('Gerät C lädt die neue Version');
    C.swap(null);
    await C.page.reload();
    await C.page.waitForSelector('nav:not([hidden])');
    await synced(C.page);
    await tab(C.page, 'enter');
    ok(await C.page.locator('button.entry', { hasText: '12,50' }).count() === 1, 'alte Ausgabe noch da');
    await tab(C.page, 'wealth');
    ok((await bigText(C.page)).includes('19.430,00'), 'Vermögen nach Update auf Gerät C');
    await syncNow(C.page); await synced(C.page);
    ok(await C.page.locator('text=Konto 2').count() === 0 && await C.page.locator('text=Depot').count() > 0, 'Update überschreibt keine neueren Einstellungen (Konto „Depot“ bleibt)');
  }

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const [name, opts] of [['vermoegen-360-hell', { width: 360 }], ['vermoegen-360-dunkel', { width: 360, dark: true }], ['vermoegen-820', { width: 820 }]]) {
      const D = await device(browser, mock, 8126 + (opts.dark ? 1 : 0) + (opts.width > 400 ? 2 : 0), opts);
      await login(D.page, false);
      await tab(D.page, 'wealth');
      await D.page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true });
      await D.page.click('button[aria-label="Weltdepot bearbeiten"]');
      await D.page.screenshot({ path: path.join(SHOTS, name.replace('vermoegen', 'posten') + '.png') });
      await tab(D.page, 'report');
      await D.page.locator('details.dd summary').first().click();
      await D.page.screenshot({ path: path.join(SHOTS, name.replace('vermoegen', 'monat') + '.png'), fullPage: true });
      await D.page.click('.seg button:has-text("Jahr")');
      await D.page.screenshot({ path: path.join(SHOTS, name.replace('vermoegen', 'jahr') + '.png'), fullPage: true });
      const over = await D.page.evaluate(() => [...document.querySelectorAll('nav button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
      ok(!over.length, name + ': Navigation passt (' + (over.join(', ') || 'ok') + ')');
      const wide = await D.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      ok(!wide, name + ': kein waagrechtes Scrollen');
      ok(!D.page.errors.length, name + ': keine Fehler ' + D.page.errors.join(' | '));
      await D.ctx.close();
    }
  }

  for (const [n, d] of [['A', A], ['B', B], ['C', C]]) if (d) ok(!d.page.errors.length, 'Gerät ' + n + ' ohne JS-Fehler ' + d.page.errors.join(' | '));
  await browser.close();
  console.log(failed ? '\n' + failed + ' Prüfung(en) fehlgeschlagen' : '\nAlle Prüfungen bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
