import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = `${ROOT}bin/opencoa-validate.mjs`;

const run = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('CLI: compliant example exits with code 0 and reports PASS', () => {
  const result = run(['examples/compliant.json']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Overall: PASS/);
  for (const rule of ['syntax', 'required', 'scope', 'assay', 'loq', 'sha256']) {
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
  assert.match(result.stdout, /WARN\s+loq/);
  assert.match(result.stdout, /FAIL\s+sha256/);
});

test('CLI: --json outputs a parseable report', () => {
  const result = run(['examples/compliant.json', '--json']);
  assert.equal(result.status, 0);
  const report = JSON.parse(result.stdout);
  assert.equal(report.overall, 'PASS');
  assert.equal(report.checks.length, 6);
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
