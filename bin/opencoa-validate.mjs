#!/usr/bin/env node
/**
 * OpenCOA v1.0.0 validator — zero-dependency CLI.
 * Usage: node bin/opencoa-validate.mjs <document.json> [--json] [--quiet]
 * Exit codes: 0 = PASS, 1 = WARN, 2 = FAIL, 3 = usage or read error.
 */
import { readFileSync } from 'node:fs';

const METALS = ['lead', 'cadmium', 'mercury', 'arsenic'];
const LOQ_THRESHOLD_MG_KG = 0.5;
const LABELS = {
  syntax: 'JSON syntax',
  required: 'Required fields present',
  scope: 'Scope covers the finished product',
  assay: 'At least one measured assay',
  loq: 'LOQ declared for the four metals',
  sha256: 'SHA-256 format',
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function validate(data) {
  const checks = [];
  const add = (id, status, detail) => checks.push({ id, label: LABELS[id], status, detail });

  if (!isObject(data)) {
    add('required', 'FAIL', 'The document root must be a JSON object.');
    return { overall: 'FAIL', checks };
  }

  const missing = [];
  if (typeof data.schema_version !== 'string' || data.schema_version.trim() === '') missing.push('schema_version');
  const product = isObject(data.product) ? data.product : {};
  if (typeof product.batch_number !== 'string' || product.batch_number.trim() === '') missing.push('product.batch_number');
  const laboratory = isObject(data.laboratory) ? data.laboratory : {};
  if (
    typeof laboratory.iso_17025_certificate_number !== 'string' ||
    laboratory.iso_17025_certificate_number.trim() === ''
  ) {
    missing.push('laboratory.iso_17025_certificate_number');
  }
  add(
    'required',
    missing.length ? 'FAIL' : 'PASS',
    missing.length
      ? `Missing required field(s): ${missing.join(', ')}.`
      : 'schema_version, product.batch_number and laboratory.iso_17025_certificate_number are present.',
  );

  if (data.scope === 'finished_product') {
    add('scope', 'PASS', 'scope is finished_product.');
  } else if (data.scope === 'raw_material') {
    add('scope', 'WARN', 'scope is raw_material: the assembled finished lot is not covered by this certificate.');
  } else {
    add('scope', 'WARN', 'scope is missing or not one of finished_product, raw_material.');
  }

  const assays = Array.isArray(data.assays) ? data.assays : [];
  const measured = assays.filter(
    (assay) =>
      isObject(assay) &&
      assay.by_input_only === false &&
      typeof assay.method === 'string' &&
      assay.method.trim() !== '',
  );
  if (measured.length > 0) {
    add('assay', 'PASS', `${measured.length} assay(s) declare by_input_only false with a method.`);
  } else if (assays.length === 0) {
    add('assay', 'WARN', 'No assay entries are declared.');
  } else {
    add('assay', 'WARN', 'Every assay entry is declared by_input_only: no analytical measurement on the lot is recorded.');
  }

  const contaminants = isObject(data.contaminants) ? data.contaminants : {};
  const loqIssues = [];
  for (const metal of METALS) {
    const entry = contaminants[metal];
    if (!isObject(entry)) {
      loqIssues.push(`${metal}: not declared`);
      continue;
    }
    if (typeof entry.loq !== 'number' || !(entry.loq > 0)) {
      loqIssues.push(`${metal}: loq missing`);
      continue;
    }
    const unit = String(entry.unit ?? '').toLowerCase();
    if (entry.below_loq === true && (unit === 'mg/kg' || unit === 'ppm') && entry.loq >= LOQ_THRESHOLD_MG_KG) {
      loqIssues.push(`${metal}: below_loq true with loq ${entry.loq} ${entry.unit}`);
    }
  }
  add(
    'loq',
    loqIssues.length ? 'WARN' : 'PASS',
    loqIssues.length
      ? `${loqIssues.join('; ')}.`
      : 'LOQ values are declared for lead, cadmium, mercury and arsenic; no below-LOQ entry sits at or above 0.5 mg/kg.',
  );

  const source = isObject(data.source_integrity) ? data.source_integrity : {};
  const sha = source.pdf_sha256;
  if (sha === undefined || sha === null || sha === '') {
    add('sha256', 'PASS', 'pdf_sha256 not provided (optional field).');
  } else if (typeof sha === 'string' && /^[a-f0-9]{64}$/i.test(sha)) {
    add('sha256', 'PASS', 'pdf_sha256 is a valid 64-character hexadecimal digest.');
  } else {
    add('sha256', 'FAIL', 'pdf_sha256 is not a 64-character hexadecimal SHA-256 digest.');
  }

  const order = { PASS: 0, WARN: 1, FAIL: 2 };
  const overall = checks.reduce((worst, check) => (order[check.status] > order[worst] ? check.status : worst), 'PASS');
  return { overall, checks };
}

function parseText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return {
      overall: 'FAIL',
      checks: [{ id: 'syntax', label: LABELS.syntax, status: 'FAIL', detail: 'The document is not valid JSON.' }],
    };
  }
  const result = validate(data);
  return {
    overall: result.overall,
    checks: [{ id: 'syntax', label: LABELS.syntax, status: 'PASS', detail: 'The document parses as JSON.' }, ...result.checks],
  };
}

const args = process.argv.slice(2);
const target = args.find((arg) => !arg.startsWith('--'));
const asJson = args.includes('--json');
const quiet = args.includes('--quiet');

if (!target) {
  console.error('Usage: opencoa-validate <document.json> [--json] [--quiet]');
  process.exit(3);
}

let text;
try {
  text = readFileSync(target, 'utf8');
} catch (error) {
  console.error(`Cannot read ${target}: ${error.message}`);
  process.exit(3);
}

const result = parseText(text);

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else if (!quiet) {
  console.log(`OpenCOA v1.0.0 validation — ${target}`);
  for (const check of result.checks) {
    console.log(`${check.status.padEnd(5)}  ${check.id.padEnd(9)} ${check.detail}`);
  }
  console.log(`Overall: ${result.overall}`);
}

process.exit(result.overall === 'PASS' ? 0 : result.overall === 'WARN' ? 1 : 2);
