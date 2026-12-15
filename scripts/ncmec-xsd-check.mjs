// Checks the XML Web Whimsy would send to NCMEC against NCMEC's own schema, without sending anything anywhere.
//
// Usage: node scripts/ncmec-xsd-check.mjs <ncmec.xsd> <dir with xmllint-wasm installed>
//   - the schema: GET https://report.cybertip.org/ispws/xsd with the NCMEC credentials (read-only; it is not kept in git)
//   - the validator: `npm install xmllint-wasm@4.0.2` in a scratch folder (not a project dependency)
// Exits non-zero if any sample report or file details document is not valid.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const [xsdPath, lintDir] = process.argv.slice(2);
if (!xsdPath || !lintDir) {
  console.error('usage: node scripts/ncmec-xsd-check.mjs <ncmec.xsd> <dir with xmllint-wasm>');
  process.exit(2);
}
const { validateXML } = createRequire(path.resolve(lintDir, 'package.json'))('xmllint-wasm');

const entry = `
import { fileXml, reportXml } from './web/src/lib/safety/cybertip';
const reporter = { firstName: 'Test', lastName: 'Reporter', email: 'reporter@example.com', phone: '555-0100', countryCallingCode: '+1', companyName: 'Example LLC' };
const person = { id: 'uid-123', screenName: 'maker', displayName: 'A Maker', email: 'maker@example.com', ip: '203.0.113.5', ipAt: Date.UTC(2026, 0, 1), disabled: true };
const at = Date.UTC(2026, 0, 2);
const samples = {
  'report, everything': reportXml({ words: 'KNOWN CONTENT MATCH: test wording & <escapes>.', at, url: 'https://example.com/themes/x', reporter, person, files: [] }),
  'report, the least': reportXml({ words: '', at, url: null, reporter: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, person: { id: 'u', screenName: '', displayName: '', email: '', ip: '', ipAt: null, disabled: false }, files: [] }),
  'file details': fileXml('12345', 'b0754af766b426f2928a02c651ed4b99', { name: 'file-0-abc', md5: 'd41d8cd98f00b204e9800998ecf8427e', sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', uploadedAt: at, public: false }),
};
console.log(JSON.stringify(samples));
`;
const out = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, external: ['sharp', 'firebase-admin'], logLevel: 'error' });
const code = out.outputFiles[0].text;
const { execFileSync } = await import('node:child_process');
const samples = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }));

const schema = readFileSync(xsdPath, 'utf8');
let bad = 0;
for (const [name, xml] of Object.entries(samples)) {
  const r = await validateXML({ xml: [{ fileName: `${name}.xml`, contents: xml }], schema: [{ fileName: 'ncmec.xsd', contents: schema }] });
  console.log(r.valid ? 'ok  ' : 'FAIL', name);
  if (!r.valid) {
    bad++;
    for (const e of r.errors) console.log('     ', e.message ?? e.rawMessage ?? e);
  }
}
process.exit(bad ? 1 : 0);
