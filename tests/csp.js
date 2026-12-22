// Trägt die Prüfsumme des Skripts in die Content-Security-Policy ein.
// Nach JEDER Änderung am Skript in index.html ausführen: node tests/csp.js <Ordner mit index.html>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const f = path.join(path.resolve(process.argv[2] || '.'), 'index.html');
const s = fs.readFileSync(f, 'utf8');
const hash = crypto.createHash('sha256').update(s.match(/<script>([\s\S]*?)<\/script>/)[1]).digest('base64');
const out = s.replace(/'sha256-[^']*'/, "'sha256-" + hash + "'");
if (!out.includes(hash)) { console.error('Keine CSP gefunden'); process.exit(1); }
fs.writeFileSync(f, out);
console.log('CSP-Prüfsumme: sha256-' + hash);
