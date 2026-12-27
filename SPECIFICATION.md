# OpenCOA v1.0.0 — Specification

| Field | Value |
| --- | --- |
| Document | OpenCOA v1.0.0 |
| Published | 2026-12-27 |
| Canonical URL | https://actaprobata.org/standards/opencoa |
| Schema | `schemas/opencoa-v1.0.schema.json` (JSON Schema Draft 2020-12) |
| Example | `examples/compliant.json` |
| License | CC BY 4.0 |
| Governance | https://actaprobata.org/charter |

## 1. Scope and normative language

OpenCOA v1.0.0 defines a JSON document that records a certificate of analysis covering a dietary
supplement lot. It names the fields, the validation rules and the integrity controls that make a
measurement checkable by a third party.

The key words MUST, MUST NOT, SHOULD and MAY are to be interpreted as described in RFC 2119 and RFC 8174.

A document conforms to OpenCOA v1.0.0 when it validates against `schemas/opencoa-v1.0.schema.json` and
passes the nine normative rules of section 3. The v1.0.1 patch adds the left-censored result model, the
exposure arithmetic of AP-M05 and the accreditation-scope fields as optional members and additional
rules; no existing field name or type is changed.

## 2. Document structure

The document is a single JSON object with ten required top-level members. Field paths use dots for
nesting and brackets for array elements.

| Field path | Type | Required | Definition |
| --- | --- | --- | --- |
| `schema_version` | string | Yes | Fixed value `1.0.0`. |
| `document_id` | string | Yes | Identifier of this certificate document. |
| `issued_at` | string, ISO 8601 date-time | Yes | Issuance date of the document. |
| `scope` | enum: `finished_product`, `raw_material` | Yes | `finished_product` covers the assembled lot; `raw_material` covers an input material only. |
| `product.name` | string | Yes | Product name as printed on the label. |
| `product.brand` | string | Yes | Brand name as printed on the label. |
| `product.batch_number` | string | Yes | Lot or batch number; the sample identification on the laboratory report must match it. |
| `product.serving_size_g` | number | Yes | Serving size in grams; used for the exposure arithmetic of AP-M05. |
| `product.daily_serving_mass_g` | number | No | Daily serving mass in grams when it differs from one serving; takes precedence over `serving_size_g`. |
| `product.manufacture_date` | string, date | No | Manufacture date printed on the lot. |
| `product.expiry_date` | string, date | No | Expiry date printed on the lot. |
| `laboratory.name` | string | Yes | Name of the laboratory that issued the report. |
| `laboratory.country` | string | Yes | Country of the laboratory. |
| `laboratory.accreditation_body` | string | Yes | Accrediting body, typically a signatory of ILAC or EA. |
| `laboratory.iso_17025_certificate_number` | string | Yes | Certificate number; the scope of the certificate must cover the methods declared in the report. |
| `laboratory.report_reference` | string | Yes | Report reference printed on the certificate of analysis. |
| `laboratory.analysis_date` | string, date | Yes | Date of the analysis; normally on or after the manufacture date. |
| `laboratory.accreditation_scope_url` | string | No | Published URL of the accreditation scope on which the matrix and the method can be checked. |
| `laboratory.matrix_method_in_scope` | boolean | No | True when the declared matrix and method are stated inside the scope of the certificate. |
| `assays[]` | array of objects, minimum one entry | Yes | One entry per analyte, with the method, the claim, the measured value and its LOQ. |
| `assays[].analyte` | string | Yes | Analyte name and chemical form when relevant. |
| `assays[].cas_number` | string, CAS pattern | No | CAS registry number of the analyte. |
| `assays[].method` | string | Yes | Analytical method, for example HPLC-UV, UPLC-MS/MS or ICP-MS with the validation standard. |
| `assays[].label_claim` | number | Yes | Amount declared per serving, expressed in `unit`. |
| `assays[].measured_value` | number | Yes | Value measured on the lot, expressed in `unit`. |
| `assays[].loq` | number | Yes | Limit of quantification of the method, expressed in `unit`. |
| `assays[].unit` | string | Yes | Unit of the claim, the measured value and the LOQ. |
| `assays[].by_input_only` | boolean | Yes | True when the value is derived from input documents instead of a measurement on the lot (AP-M04). |
| `assays[].status` | enum: `PASS`, `WARN`, `FAIL` | Yes | Status of the laboratory comparison against the label claim. |
| `contaminants.lead` | object | Yes | Lead entry; the same structure applies to cadmium, mercury and arsenic. |
| `contaminants.{metal}.value` | number or null | Yes | Measured concentration; `null` when the result is left-censored (below the LOQ). |
| `contaminants.{metal}.qualifier` | enum: `<LOQ`, `<=`, `=`, `>` | No | Relation of the reported value to the true concentration; `<LOQ` marks a left-censored result. |
| `contaminants.{metal}.unit` | enum: `mg/kg`, `ppm` | Yes | Both units are numerically identical. |
| `contaminants.{metal}.loq` | number | Yes | Limit of quantification of the metal method (see AP-M05 for the threshold). |
| `contaminants.{metal}.below_loq` | boolean | Yes | True when the result is reported below the limit of quantification. |
| `contaminants.{metal}.method` | string | Yes | Analytical method, typically ICP-MS. |
| `contaminants.{metal}.speciation_performed` | boolean | No | True when the laboratory reports a speciation (for example inorganic arsenic). |
| `microbiology.tamc_cfu_g` | number | Yes | Total aerobic microbial count, colony-forming units per gram. |
| `microbiology.tymc_cfu_g` | number | Yes | Total yeast and mould count, colony-forming units per gram. |
| `microbiology.e_coli` | string | Yes | Result expressed against a declared sample mass. |
| `microbiology.salmonella` | string | Yes | Result expressed against a declared sample mass. |
| `microbiology.staphylococcus_aureus` | string | Yes | Result expressed against a declared sample mass. |
| `microbiology.method` | string | Yes | Microbiological method reference. |
| `source_integrity.pdf_sha256` | string, 64 hex characters | Yes | SHA-256 digest of the source PDF; a later change to the file changes the digest. |
| `source_integrity.redactions_disclosed` | boolean | Yes | True when the published document carries redactions that are declared. |
| `source_integrity.redaction_notes` | string | No | Description of each redaction. |

## 3. Validation rules

Nine deterministic rules are evaluated by every conforming validator; each returns one of three factual
statuses.

1. **JSON syntax.** The document MUST parse as JSON; an unparseable document is reported as FAIL on
   the syntax rule and the remaining rules are not evaluated.
2. **Required fields.** FAIL when `schema_version`, `product.batch_number` or
   `laboratory.iso_17025_certificate_number` is missing.
3. **Scope.** WARN when `scope` is not `finished_product`; `raw_material` means the assembled lot is
   not covered by this certificate.
4. **Measured assay.** WARN when no `assays` entry has `by_input_only: false` with a method.
5. **Metal LOQ.** WARN when an LOQ is missing for one of the four metals. When the daily serving mass is
   absent, the generic heuristic applies: WARN when `below_loq` is true with an LOQ at or above 0.5 mg/kg
   (ppm).
6. **Left-censored encoding.** WARN when a result below the LOQ is encoded as numeric zero instead of
   `null` with `qualifier: "<LOQ"`, because `< LOQ` does not prove zero concentration.
7. **Exposure at the LOQ.** With a daily serving mass in grams, the maximum non-excluded exposure
   E = LOQ (mg/kg) x serving (g/day) is computed in µg/day (1 mg/kg equals 1 µg/g) and compared with the
   AP-M05 benchmarks: 0.5 µg/day for lead (California Proposition 65 MADL), 5 µg/day for lead and cadmium
   (USP `<2232>`), 15 µg/day for total mercury and inorganic arsenic (USP `<2232>`). WARN when the ceiling
   exceeds the most protective benchmark of the element.
8. **Accreditation scope.** WARN when `matrix_method_in_scope` is not true or `accreditation_scope_url` is
   absent: an ISO/IEC 17025 certificate number alone does not prove that the matrix and the method fall
   inside the accreditation scope of the laboratory.
9. **SHA-256 format.** FAIL when `source_integrity.pdf_sha256` is provided and is not 64 hexadecimal
   characters.

The overall status of a report is the worst status among the rules: FAIL over WARN over PASS.

## 4. Conformance

A **conforming document** validates against `schemas/opencoa-v1.0.schema.json` and carries every
required field of section 2.

A **conforming validator** applies the rules of section 3 in the stated order and reports, for each
rule, one of the statuses `PASS`, `WARN`, `FAIL` with a technical detail line. It MUST NOT emit a
status outside that vocabulary.

A **conformance report** is a JSON or Markdown document that lists the rule identifier, the status and
the detail line for every rule, together with the SHA-256 digest of the validated document.

## 5. Examples

| File | Expected result |
| --- | --- |
| `examples/compliant.json` | PASS on every rule |
| `examples/non-compliant.json` | FAIL on the required fields and SHA-256 rules; WARN on scope, assay, left-censored encoding, exposure and accreditation scope |

```bash
node bin/opencoa-validate.mjs examples/compliant.json        # exit code 0
node bin/opencoa-validate.mjs examples/non-compliant.json    # exit code 2
```

## 6. Versioning

The `schema_version` member is fixed to `1.0.0` for this release. A breaking change of a field name,
a type or a required member increments the major number and publishes a new schema file; a new rule
or a new optional field increments the minor number. Every version is published with a persistent DOI
and stays available at its canonical URL.

### 6.1 Patch 1.0.1 (documentation, schema and validator; no release)

The 1.0.1 patch keeps `schema_version` at `1.0.0` and adds: the optional `qualifier` member and the
`null` value for metal results below the LOQ, `product.daily_serving_mass_g`,
`laboratory.accreditation_scope_url` and `laboratory.matrix_method_in_scope`, and the three rules
`censored`, `exposure` and `accreditation`. The signed 1.1.0 release is reserved for the Ed25519
signature and the `.well-known/opencoa.json` discovery document.

## 7. References

- JSON Schema Draft 2020-12 — https://json-schema.org/draft/2020-12/schema
- ISO/IEC 17025:2017 — https://www.iso.org/standard/66912.html
- Commission Regulation (EU) 2023/915 — https://eur-lex.europa.eu/eli/reg/2023/915/oj
- USP `<2232>` Elemental Contaminants in Dietary Supplements — https://doi.usp.org/USPNF/USPNF_M5291_02_01.html
- AP-M forensic taxonomy — https://actaprobata.org/taxonomy/
- ACTA PROBATA Charter — https://actaprobata.org/charter/
