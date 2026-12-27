#!/usr/bin/env node
/**
 * OpenCOA v1.0 validator — zero-dependency CLI.
 * Usage: node bin/opencoa-validate.mjs <document.json> [--json] [--quiet]
 * Exit codes: 0 = PASS, 1 = WARN, 2 = FAIL, 3 = usage or read error.
 *
 * v1.0.1 patch: left-censored results (< LOQ) are encoded as null with a qualifier, the
 * maximum non-excluded daily exposure E = LOQ x serving is compared with the AP-M05
 * benchmarks, and the accreditation scope of the laboratory is a declared field.
 * Logic parity with actaprobata.org/specs/ap-m05 and the browser validator on
 * /standards/opencoa.
 */
import { readFileSync } from 'node:fs';

const METALS = ['lead', 'cadmium', 'mercury', 'arsenic'];
const LOQ_THRESHOLD_MG_KG = 0.5;
const EXPOSURE_BENCHMARKS = {
  lead: [
    { label: 'California Proposition 65 MADL', value: 0.5 },
    { label: 'USP <2232> permitted daily exposure', value: 5 },
  ],
  cadmium: [{ label: 'USP <2232> permitted daily exposure', value: 5 }],
  mercury: [{ label: 'USP <2232> permitted daily exposure (total mercury)', value: 15 }],
  arsenic: [{ label: 'USP <2232> permitted daily exposure (inorganic arsenic)', value: 15 }],
};
const LABELS = {
  syntax: 'JSON syntax',
  required: 'Required fields present and ISO dates parseable',
  scope: 'Scope covers the finished product',
  assay: 'At least one measured assay',
  loq: 'LOQ declared for the four metals',
  censored: 'Left-censored results encoded as null with a qualifier',
  exposure: 'Daily exposure at the LOQ against the AP-M05 benchmarks',
  accreditation: 'Accreditation scope covers the matrix and the method',
  sha256: 'SHA-256 format',
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** True only for a real calendar date in ISO 8601 form (YYYY-MM-DD), optionally with time and zone. */
function isIsoDate(value, { withTime = false } = {}) {
  if (typeof value !== 'string') return false;
  const pattern = withTime
    ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(:(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/
    : /^(\d{4})-(\d{2})-(\d{2})$/;
  const match = pattern.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  if (withTime) {
    const hours = Number(match[4]);
    const minutes = Number(match[5]);
    const seconds = match[7] === undefined ? 0 : Number(match[7]);
    if (hours > 23 || minutes > 59 || seconds > 60) return false;
  }
  return true;
}

function servingMassG(data) {
  const product = isObject(data?.product) ? data.product : {};
  if (typeof product.daily_serving_mass_g === 'number' && product.daily_serving_mass_g > 0) {
    return product.daily_serving_mass_g;
  }
  if (typeof product.serving_size_g === 'number' && product.serving_size_g > 0) return product.serving_size_g;
  return null;
}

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
  const dateIssues = [];
  const dateFields = [
    ['issued_at', data.issued_at, true],
    ['product.manufacture_date', product.manufacture_date, false],
    ['product.expiry_date', product.expiry_date, false],
    ['laboratory.analysis_date', laboratory.analysis_date, false],
  ];
  for (const [field, value, withTime] of dateFields) {
    if (value === undefined || value === null || value === '') continue;
    if (!isIsoDate(value, { withTime })) {
      dateIssues.push(`${field} = ${JSON.stringify(value)} is not a valid ISO 8601 ${withTime ? 'date-time' : 'date'} (or names an impossible calendar day).`);
    }
  }
  const requiredProblems = [];
  if (missing.length > 0) requiredProblems.push(`Missing required field(s): ${missing.join(', ')}.`);
  if (dateIssues.length > 0) requiredProblems.push(dateIssues.join(' '));
  add(
    'required',
    requiredProblems.length ? 'FAIL' : 'PASS',
    requiredProblems.length
      ? requiredProblems.join(' ')
      : 'schema_version, product.batch_number and laboratory.iso_17025_certificate_number are present; the declared dates are valid ISO 8601 calendar dates.',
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
  const mass = servingMassG(data);
  const loqIssues = [];
  for (const metal of METALS) {
    const entry = contaminants[metal];
    if (!isObject(entry)) {
      loqIssues.push(`${metal}: not declared`);
      continue;
    }
    if (typeof entry.loq !== 'number' || !Number.isFinite(entry.loq) || entry.loq === 0) {
      loqIssues.push(`${metal}: loq missing`);
    } else if (entry.loq < 0) {
      loqIssues.push(`${metal}: loq ${entry.loq} is negative and cannot bound a result`);
    }
  }
  if (mass === null) {
    for (const metal of METALS) {
      const entry = contaminants[metal];
      if (!isObject(entry)) continue;
      const unit = String(entry.unit ?? '').toLowerCase();
      if (entry.below_loq === true && (unit === 'mg/kg' || unit === 'ppm') && typeof entry.loq === 'number' && entry.loq >= LOQ_THRESHOLD_MG_KG) {
        loqIssues.push(`${metal}: below_loq true with loq ${entry.loq} ${entry.unit}`);
      }
    }
  }
  const loqPrefix =
    mass === null
      ? 'Daily serving mass absent (product.daily_serving_mass_g or product.serving_size_g): generic LOQ >= 0.5 mg/kg heuristic applied, the AP-M05 exposure E = LOQ x serving is not computed. '
      : '';
  add(
    'loq',
    loqIssues.length ? 'WARN' : 'PASS',
    loqIssues.length
      ? `${loqPrefix}${loqIssues.join('; ')}.`
      : mass === null
        ? `${loqPrefix}LOQ values are declared for lead, cadmium, mercury and arsenic; no below-LOQ entry sits at or above 0.5 mg/kg.`
        : 'LOQ values are declared for lead, cadmium, mercury and arsenic; the exposure ceiling is computed per metal on the declared serving mass.',
  );

  const censoredIssues = [];
  for (const metal of METALS) {
    const entry = contaminants[metal];
    if (!isObject(entry)) continue;
    const below = entry.below_loq === true || entry.qualifier === '<LOQ';
    if (below && typeof entry.value === 'number' && entry.value === 0) {
      censoredIssues.push(
        `${metal}: Left-censored result (< LOQ) should be encoded as null with qualifier '<LOQ' rather than numeric zero, because '< LOQ' does not prove zero concentration.`,
      );
    }
    if (below && entry.value !== null && entry.qualifier === undefined) {
      censoredIssues.push(`${metal}: below_loq is true without an explicit qualifier; declare qualifier '<LOQ'.`);
    }
    if (!below && (entry.value === null || entry.value === undefined)) {
      censoredIssues.push(`${metal}: value is null while below_loq is not true; a null value is a censored result.`);
    }
    if (typeof entry.value === 'number' && !Number.isFinite(entry.value)) {
      censoredIssues.push(`${metal}: value ${entry.value} is not a finite number.`);
    } else if (typeof entry.value === 'number' && entry.value < 0) {
      censoredIssues.push(`${metal}: value ${entry.value} is negative; a concentration cannot be below zero.`);
    }
    if (below && typeof entry.value === 'number' && entry.value > 0 && entry.qualifier !== '<LOQ') {
      censoredIssues.push(`${metal}: below_loq is true while a positive value (${entry.value}) is printed; declare either a censored null or a quantified result.`);
    }
  }
  add(
    'censored',
    censoredIssues.length ? 'WARN' : 'PASS',
    censoredIssues.length
      ? `${censoredIssues.join(' ')}`
      : 'No censored metal result is encoded as numeric zero; censored results use null with qualifier "<LOQ".',
  );

  const rawServingValues = [product.daily_serving_mass_g, product.serving_size_g].filter(
    (value) => value !== undefined && value !== null,
  );
  const invalidServing = rawServingValues.find((value) => typeof value !== 'number' || !Number.isFinite(value) || value <= 0);
  if (mass === null) {
    add(
      'exposure',
      'WARN',
      invalidServing !== undefined
        ? `Declared daily serving mass ${JSON.stringify(invalidServing)} is not a positive number and is rejected; E = LOQ x serving is not computed and the generic LOQ >= 0.5 mg/kg heuristic is applied instead (see the loq rule).`
        : 'Daily serving mass absent: E = LOQ x serving cannot be computed; the generic LOQ >= 0.5 mg/kg heuristic is applied instead (see the loq rule).',
    );
  } else {
    const parts = [];
    const exceeded = [];
    for (const metal of METALS) {
      const entry = contaminants[metal];
      if (!isObject(entry)) continue;
      const unit = String(entry.unit ?? '').toLowerCase();
      const comparable = unit === 'mg/kg' || unit === 'ppm';
      const censored = entry.below_loq === true || entry.value === null || entry.value === undefined;
      if (!censored || !comparable || typeof entry.loq !== 'number' || !(entry.loq > 0)) continue;
      const benchmarks = EXPOSURE_BENCHMARKS[metal];
      const strictest = benchmarks.reduce((worst, item) => (item.value < worst.value ? item : worst), benchmarks[0]);
      const exposure = entry.loq * mass;
      const text = `${metal}: ${exposure} µg/day (LOQ ${entry.loq} ${entry.unit} x ${mass} g/day) against ${strictest.value} µg/day ${strictest.label}`;
      parts.push(text);
      if (exposure > strictest.value) exceeded.push(text);
    }
    if (parts.length === 0) {
      add(
        'exposure',
        'PASS',
        `No left-censored metal result requires an exposure ceiling at the declared serving mass of ${mass} g/day.`,
      );
    } else if (exceeded.length > 0) {
      add(
        'exposure',
        'WARN',
        `Maximum non-excluded exposure exceeds the benchmark: ${exceeded.join('; ')}. The LOQ, not the result, carries the finding (AP-M05).`,
      );
    } else {
      add('exposure', 'PASS', `Maximum non-excluded exposure E = LOQ x serving: ${parts.join('; ')}.`);
    }
  }

  const scopeUrl = laboratory.accreditation_scope_url;
  if (laboratory.matrix_method_in_scope === true && typeof scopeUrl === 'string' && scopeUrl.trim() !== '') {
    add(
      'accreditation',
      'PASS',
      'matrix_method_in_scope is true and accreditation_scope_url is provided.',
    );
  } else {
    add(
      'accreditation',
      'WARN',
      "An ISO/IEC 17025 certificate number alone does not prove that this matrix and this method fall inside the laboratory's accreditation scope; declare matrix_method_in_scope and accreditation_scope_url so the scope can be checked.",
    );
  }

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
    console.log(`${check.status.padEnd(5)}  ${check.id.padEnd(13)} ${check.detail}`);
  }
  console.log(`Overall: ${result.overall}`);
}

process.exit(result.overall === 'PASS' ? 0 : result.overall === 'WARN' ? 1 : 2);
