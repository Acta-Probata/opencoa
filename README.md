# OpenCOA v1.0.0

**Open JSON Schema and verification standard for dietary supplement certificates of analysis.**

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25690121.svg)](https://doi.org/10.5281/zenodo.25690121)

| Field | Value |
| --- | --- |
| Standard | OpenCOA |
| Version | 1.0.0 |
| Published | 2026-12-27 |
| Canonical specification | https://actaprobata.org/standards/opencoa |
| Charter and governance | https://actaprobata.org/charter |
| JSON Schema dialect | JSON Schema Draft 2020-12 |
| License | CC BY 4.0 |
| Maintained by | Acta Probata |

OpenCOA v1.0.0 defines the fields, the validation rules and the integrity controls of a certificate of
analysis (CoA) that covers a dietary supplement lot. A conforming document names the accredited
laboratory and its ISO/IEC 17025 certificate number, the analytical method with its limit of
quantification, the declared scope, and the SHA-256 digest of the source PDF.

## Repository layout

| Path | Content |
| --- | --- |
| `SPECIFICATION.md` | Normative specification, in parity with https://actaprobata.org/standards/opencoa |
| `schemas/opencoa-v1.0.schema.json` | JSON Schema Draft 2020-12 |
| `examples/compliant.json` | Generic compliant example (no commercial brand) |
| `examples/non-compliant.json` | Generic example with three WARN and two FAIL conditions |
| `bin/opencoa-validate.mjs` | Zero-dependency Node.js validator |
| `CITATION.cff` | Citation File Format 1.2.0 |
| `LICENSE` | Creative Commons Attribution 4.0 International |

## Quick start

```bash
node bin/opencoa-validate.mjs examples/compliant.json
node bin/opencoa-validate.mjs examples/non-compliant.json
node bin/opencoa-validate.mjs examples/compliant.json --json
```

Exit codes: `0` PASS, `1` WARN, `2` FAIL, `3` usage or read error.

The same validation engine runs in the browser on
https://actaprobata.org/standards/opencoa/#validator and the PDF inspector on
https://actaprobata.org/coa-check/ produces the `source_integrity.pdf_sha256` value expected by this
standard.

## Conformance in one sentence

A document conforms to OpenCOA v1.0.0 when it validates against `schemas/opencoa-v1.0.schema.json` and
passes the six normative rules of `SPECIFICATION.md`; a validation report uses three factual statuses:
`PASS`, `WARN`, `FAIL`.

## Citation

| Identifier | Value |
| --- | --- |
| Version DOI (v1.0.0) | 10.5281/zenodo.25690121 — https://doi.org/10.5281/zenodo.25690121 |
| Concept DOI (all versions) | 10.5281/zenodo.25690120 — https://doi.org/10.5281/zenodo.25690120 |
| Zenodo archive | https://zenodo.org/records/25690121 |

Machine-readable citation metadata is in `CITATION.cff` (Citation File Format 1.2.0).

## Funding

Initiated and funded by Maison XIX · CC BY 4.0. Zero advertising, zero affiliate links, zero paid seals.
