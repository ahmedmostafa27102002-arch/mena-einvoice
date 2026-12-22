# mena-einvoice

[![CI](https://github.com/ahmedmostafa27102002-arch/mena-einvoice/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmedmostafa27102002-arch/mena-einvoice/actions/workflows/ci.yml)
[![Playground](https://img.shields.io/badge/Live%20Playground-GitHub%20Pages-10b981.svg)](https://ahmedmostafa27102002-arch.github.io/mena-einvoice/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

**Zero-dependency, isomorphic TypeScript SDK** for **Egyptian Tax Authority (ETA)** e-Invoicing (`v1.0`) & e-Receipts (`v1.2`) and **Saudi Arabia ZATCA (Fatoora)** Phase 1 & Phase 2 (`UBL 2.1 XML`, `W3C Canonical XML 1.1`, `TLV Base64 QR` encoder/decoder, and `BR-KSA` validation).

Runs identically in **Node.js (>=18)**, **Edge Workers (Vercel / Cloudflare)**, and **modern browsers** with dual **ESM + CommonJS** exports and strict TypeScript `.d.ts` declarations.

> **مكتبة TypeScript موحّدة بدون أي اعتماديات خارجية (Zero Dependencies)** لبناء والتحقق من وتطبيع الفاتورة الإلكترونية والإيصال الإلكتروني في **مصر (Egypt ETA v1.0 & e-Receipt v1.2)** و**السعودية (Saudi ZATCA Phase 1 & Phase 2 — UBL 2.1 XML & TLV QR)**، تعمل على Node.js والمتصفح مباشرة.
>
> 🔗 **Live Interactive Validator & QR/XML Playground:** https://ahmedmostafa27102002-arch.github.io/mena-einvoice/

---

## Why `mena-einvoice`?

| Capability | Egypt ETA (`mena-einvoice/eta`) | Saudi ZATCA (`mena-einvoice/zatca`) |
|---|---|---|
| **Document Builders** | Official e-Invoice `v1.0` JSON (`T1` VAT, `T2` Table Tax, `T4` WHT) + B2C e-Receipt `v1.2` | UBL 2.1 `<Invoice>` XML (`388` Invoice, `381` Credit Note, `383` Debit Note, B2B `0100000` & B2C `0200000`) |
| **Canonicalization & Hashing** | Official ETA Canonical JSON Serialization + SHA-256 Hex Digest & automatic 64-char `header.uuid` for e-Receipts | Pure-TS **W3C Canonical XML 1.1** (`xml-c14n11`) with ZATCA BT-31 exclusions (`UBLExtensions`, `Signature`, `QR`) + SHA-256 Base64 |
| **QR / TLV Encoding** | — | Phase 1 (Tags `1..5`) & Phase 2 (Tags `1..9`) **BER-TLV Base64 Encoder & Decoder** (UTF-8 Arabic + multi-byte >127B stamps) |
| **Rule Validation** | 9-digit RIN, 14-digit National ID threshold, `EGS` item codes, UTC timestamps, note references & tax math reconciliation | `BR-KSA` validation: `3...3` 15-digit Saudi VAT, 4-digit building & 5-digit postal codes, B2B buyer checks, `ICV`, `PIH`, and credit/debit `BillingReference` |
| **Runtime Footprint** | **0 npm dependencies** (Isomorphic Web Standard UTF-8 & RFC 6234 SHA-256) | **0 npm dependencies** (No bloated `xml-crypto` or native C++ bindings) |

---

## Installation

```bash
npm install mena-einvoice
```

Supports tree-shakable subpath imports:

```ts
import { eta, zatca } from 'mena-einvoice';
// or subpath imports:
import { buildEtaInvoice, buildEtaReceipt, validateEtaInvoice } from 'mena-einvoice/eta';
import { buildZatcaUblXml, encodeZatcaQrBase64, decodeZatcaQrBase64, validateZatcaInvoice } from 'mena-einvoice/zatca';
```

---

## Quick Start

### 1. Saudi ZATCA Phase 2 (UBL 2.1 XML + C14N Hash + Fatoora QR)

```ts
import { buildZatcaUblXml, decodeZatcaQrBase64, validateZatcaInvoice } from 'mena-einvoice/zatca';

const input = {
  id: 'INV-2026-0042',
  uuid: '8e6000cf-1a98-4174-b3e7-b5d5954bc10d',
  issueDate: '2026-12-22',
  issueTime: '14:30:00',
  kind: 'invoice' as const,
  subtype: 'standard' as const,
  invoiceCounterValue: 42,
  supplier: {
    name: 'شركة النظم المتقدمة لتقنية المعلومات',
    vatNumber: '300000000000003',
    crn: '1010123456',
    address: {
      street: 'طريق الملك فهد',
      buildingNumber: '1234',
      district: 'العليا',
      city: 'الرياض',
      postalCode: '12211',
      countryCode: 'SA'
    }
  },
  customer: {
    name: 'مؤسسة الخليج للتجارة والأعمال',
    vatNumber: '311111111111113',
    address: {
      street: 'شارع الأمير سلطان',
      buildingNumber: '4321',
      district: 'الروضة',
      city: 'جدة',
      postalCode: '23423',
      countryCode: 'SA'
    }
  },
  lines: [
    { name: 'ترخيص نظام محاسبة سحابي سنوي', quantity: 2, unitPrice: 2500, vatRate: 15, taxCategory: 'S' as const }
  ]
};

const check = validateZatcaInvoice(input);
if (!check.valid) {
  console.error(check.issues);
}

const { xml, xmlHashBase64, qrBase64, totals } = buildZatcaUblXml(input);
console.log('Payable SAR:', totals.payableAmount); // 5750
console.log('SHA-256 (Base64):', xmlHashBase64);

// Decode any Fatoora Base64 QR code back into structured Tags 1..9:
const decoded = decodeZatcaQrBase64(qrBase64);
console.log(decoded.sellerName, decoded.totalWithVat, decoded.isPhase2);
```

---

### 2. Egypt ETA (e-Invoice v1.0 & e-Receipt v1.2)

```ts
import {
  buildEtaInvoice,
  buildEtaReceipt,
  computeEtaCanonicalHash,
  validateEtaInvoice
} from 'mena-einvoice/eta';

const invoice = buildEtaInvoice({
  internalID: 'EG-INV-2026-108',
  documentType: 'I',
  dateTimeIssued: '2026-12-22T14:30:00Z',
  taxpayerActivityCode: '6201',
  issuer: {
    type: 'B',
    id: '310492881',
    name: 'شركة النيل للحلول البرمجية ش.م.م',
    address: {
      branchID: '0',
      country: 'EG',
      governate: 'القاهرة',
      regionCity: 'القاهرة الجديدة',
      street: 'شارع التسعين الشمالي',
      buildingNumber: '14'
    }
  },
  receiver: {
    type: 'B',
    id: '412901332',
    name: 'الشركة المصرية للتوريدات الصناعية',
    address: {
      country: 'EG',
      governate: 'القاهرة',
      regionCity: 'مدينة نصر',
      street: 'شارع مكرم عبيد',
      buildingNumber: '22'
    }
  },
  lines: [
    {
      description: 'تطوير وتنفيذ منظومة تخطيط موارد المؤسسات',
      itemType: 'EGS',
      itemCode: 'EG-310492881-ERP01',
      quantity: 1,
      unitPriceEgp: 20000,
      discountRate: 5,
      vatRate: 14,
      whtRate: 1 // T4 Withholding Tax (1%)
    }
  ]
});

const validation = validateEtaInvoice(invoice);
const { canonicalString, sha256Hex } = computeEtaCanonicalHash(invoice);
console.log('Valid:', validation.valid, 'Total EGP:', invoice.totalAmount, 'SHA-256:', sha256Hex);

// Build B2C e-Receipt v1.2 with automatic 64-char SHA-256 header.uuid:
const receipt = buildEtaReceipt({
  dateTimeIssued: '2026-12-22T16:20:00Z',
  receiptNumber: 'RCPT-2026-0051',
  seller: {
    rin: '310492881',
    companyTradeName: 'صيدلية الشفاء الحديثة',
    branchCode: '0',
    deviceSerialNumber: 'POS-EG-99412',
    activityCode: '4772',
    branchAddress: {
      country: 'EG',
      governate: 'الشرقية',
      regionCity: 'الزقازيق',
      street: 'شارع الجلاء',
      buildingNumber: '8'
    }
  },
  lines: [
    {
      description: 'مستلزمات عناية طبية',
      itemType: 'EGS',
      itemCode: 'EG-310492881-MED10',
      quantity: 2,
      unitPriceEgp: 150,
      vatRate: 14
    }
  ]
});
console.log('e-Receipt UUID:', receipt.header.uuid);
```

---

## Development & Testing

```bash
npm install
npm run typecheck
npm test
npm run build
```

---

## Author & License

- **Author:** [Ahmed Mostafa](https://ahmedmostafa27102002-arch.github.io) ([GitHub](https://github.com/ahmedmostafa27102002-arch) · [LinkedIn](https://www.linkedin.com/in/ahmed-mostafa-007384241))
- **License:** [MIT](LICENSE)
