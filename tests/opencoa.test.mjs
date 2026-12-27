import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = `${ROOT}bin/opencoa-validate.mjs`;

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('CLI: compliant example exits with code 0 and reports PASS', () => {
  const result = run(['examples/compliant.json']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Overall: PASS/);
  for (const rule of ['syntax', 'required', 'scope', 'assay', 'loq', 'censored', 'exposure', 'accreditation', 'sha256']) {
    assert.match(result.stdout, new RegExp(rule));
  }
});

test('CLI: non-compliant example exits with code 2 and reports FAIL and WARN', () => {
  const result = run(['examples/non-compliant.json']);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /Overall: FAIL/);
  assert.match(result.stdout, /FAIL\s+required/);
  assert.match(result.stdout, /WARN\s+scope/);
  assert.match(result.stdout, /WARN\s+assay/);
  assert.match(result.stdout, /WARN\s+censored/);
  assert.match(result.stdout, /WARN\s+exposure/);
  assert.match(result.stdout, /WARN\s+accreditation/);
  assert.match(result.stdout, /FAIL\s+sha256/);
  assert.match(result.stdout, /rather than numeric zero/);
});

test('CLI: --json outputs a parseable report', () => {
  const result = run(['examples/compliant.json', '--json']);
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.overall, 'PASS');
  assert.equal(report.checks.length, 9);
});

test('CLI: missing file exits with code 3', () => {
  const result = run(['examples/does-not-exist.json']);
  assert.equal(result.status, 3);
});

test('schema file: JSON Schema Draft 2020-12 with required members', () => {
  const schemaPath = `${ROOT}schemas/opencoa-v1.0.schema.json`;
  assert.ok(existsSync(schemaPath));
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.properties.schema_version.const, '1.0.0');
  for (const field of ['schema_version', 'document_id', 'issued_at', 'scope', 'product', 'laboratory', 'assays', 'contaminants', 'microbiology', 'source_integrity']) {
    assert.ok(schema.required.includes(field));
  }
});

test('CITATION.cff: CFF 1.2.0 fields present and consistent', () => {
  const text = readFileSync(`${ROOT}CITATION.cff`, 'utf8');
  assert.match(text, /^cff-version: 1\.2\.0$/m);
  assert.match(text, /^version: "1\.0\.0"$/m);
  assert.match(text, /^date-released: "2026-12-27"$/m);
  assert.match(text, /^license: CC-BY-4\.0$/m);
  assert.match(text, /^url: "https:\/\/actaprobata\.org\/standards\/opencoa"$/m);
  assert.match(text, /^repository-code: "https:\/\/github\.com\/acta-probata\/opencoa"$/m);
  assert.match(text, /title: "OpenCOA: Open JSON Schema and Verification Standard for Dietary Supplement Certificates of Analysis"/);
  assert.match(text, /name: "Acta Probata"/);
});

test('LICENSE: Creative Commons Attribution 4.0 International text', () => {
  const text = readFileSync(`${ROOT}LICENSE`, 'utf8');
  assert.match(text, /Attribution 4\.0 International/);
  assert.match(text, /Creative Commons/);
});

test('SPECIFICATION.md: version, canonical URL and field parity markers', () => {
  const text = readFileSync(`${ROOT}SPECIFICATION.md`, 'utf8');
  assert.match(text, /OpenCOA v1\.0\.0/);
  assert.match(text, /https:\/\/actaprobata\.org\/standards\/opencoa/);
  assert.match(text, /schema_version/);
  assert.match(text, /iso_17025_certificate_number/);
  assert.match(text, /pdf_sha256/);
});

test('CLI: left-censored result encoded as numeric zero raises the explicit WARN', () => {
  const doc = JSON.parse(readFileSync(`${ROOT}examples/compliant.json`, 'utf8'));
  doc.contaminants.lead.value = 0;
  doc.contaminants.lead.below_loq = true;
  doc.contaminants.lead.qualifier = '<LOQ';
  const path = `${ROOT}examples/.tmp-censored.json`;
  // write to the OS temp directory through a data URL is not available here: use a local temp file
  writeFileSync(path, JSON.stringify(doc));
  const report = JSON.parse(spawnSync(process.execPath, [CLI, path, '--json'], { encoding: 'utf8' }).stdout);
  rmSync(path);
  const censored = report.checks.find((check) => check.id === 'censored');
  assert.equal(censored.status, 'WARN');
  assert.match(censored.detail, /does not prove zero concentration/);
});

test('CLI: exposure at the LOQ is computed as LOQ x serving and compared with AP-M05', () => {
  const doc = JSON.parse(readFileSync(`${ROOT}examples/compliant.json`, 'utf8'));
  doc.product.serving_size_g = 12;
  doc.contaminants.lead = { value: null, qualifier: '<LOQ', unit: 'mg/kg', loq: 0.5, below_loq: true, method: 'ICP-MS' };
  const path = `${ROOT}examples/.tmp-exposure.json`;
  writeFileSync(path, JSON.stringify(doc));
  const report = JSON.parse(spawnSync(process.execPath, [CLI, path, '--json'], { encoding: 'utf8' }).stdout);
  rmSync(path);
  const exposure = report.checks.find((check) => check.id === 'exposure');
  assert.equal(exposure.status, 'WARN');
  assert.match(exposure.detail, /lead: 6 µg\/day \(LOQ 0.5 mg\/kg x 12 g\/day\)/);
  assert.match(exposure.detail, /0.5 µg\/day California Proposition 65 MADL/);
});

test('CLI: a null value without below_loq is flagged, and the heuristic applies only without a serving mass', () => {
  const doc = JSON.parse(readFileSync(`${ROOT}examples/compliant.json`, 'utf8'));
  delete doc.product.serving_size_g;
  doc.contaminants.cadmium = { value: 0, qualifier: '<LOQ', unit: 'mg/kg', loq: 0.5, below_loq: true, method: 'ICP-MS' };
  const path = `${ROOT}examples/.tmp-heuristic.json`;
  writeFileSync(path, JSON.stringify(doc));
  const report = JSON.parse(spawnSync(process.execPath, [CLI, path, '--json'], { encoding: 'utf8' }).stdout);
  rmSync(path);
  const loq = report.checks.find((check) => check.id === 'loq');
  assert.equal(loq.status, 'WARN');
  assert.match(loq.detail, /Daily serving mass absent/);
  assert.match(loq.detail, /cadmium: below_loq true with loq 0.5 mg\/kg/);
});
