import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import {
  base64ToBytes,
  buildEtaInvoice,
  buildEtaReceipt,
  buildZatcaUblXml,
  bytesToBase64,
  canonicalizeAndHashZatcaXml,
  canonicalizeEtaDocument,
  computeEtaCanonicalHash,
  computeEtaReceiptUuid,
  decodeZatcaQrBase64,
  encodeZatcaQrBase64,
  sha256Base64,
  sha256Hex,
  validateEtaInvoice,
  validateZatcaInvoice
} from '../dist/esm/index.js';

const requireCjs = createRequire(import.meta.url);
const cjsPkg = requireCjs('../dist/cjs/index.js');

describe('Isomorphic Crypto Parity with node:crypto', () => {
  const vectors = [
    '',
    '0',
    'abc',
    'شركة النظم المتقدمة لتقنية المعلومات — فاتورة ضريبية 2026',
    'A'.repeat(300)
  ];

  for (const input of vectors) {
    it(`matches node:crypto SHA-256 hex & base64 for length=${input.length}`, () => {
      const expectedHex = nodeCrypto.createHash('sha256').update(input, 'utf8').digest('hex');
      const expectedB64 = nodeCrypto.createHash('sha256').update(input, 'utf8').digest('base64');
      assert.equal(sha256Hex(input), expectedHex);
      assert.equal(sha256Base64(input), expectedB64);
    });
  }

  it('round-trips Base64 across arbitrary byte lengths', () => {
    for (const len of [0, 1, 2, 3, 4, 63, 128, 255]) {
      const buf = nodeCrypto.randomBytes(len);
      const encoded = bytesToBase64(new Uint8Array(buf));
      assert.equal(encoded, buf.toString('base64'));
      const decoded = base64ToBytes(encoded);
      assert.deepEqual(Buffer.from(decoded), buf);
    }
  });
});

describe('Egypt ETA e-Invoice v1.0 & e-Receipt v1.2', () => {
  const sampleEtaInput = {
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
        description: 'منظومة ERP سحابية',
        itemType: 'EGS',
        itemCode: 'EG-310492881-ERP01',
        quantity: 1,
        unitPriceEgp: 20000,
        discountRate: 5,
        vatRate: 14,
        whtRate: 1
      }
    ]
  };

  it('reconciles T1 VAT (14%), discount (5%), and T4 WHT (1%) accurately', () => {
    const doc = buildEtaInvoice(sampleEtaInput);
    // salesTotal = 20,000; discount = 1,000; net = 19,000
    // T1 VAT (14%) = 2,660; T4 WHT (1%) = 190
    // Payable = 19,000 + 2,660 - 190 = 21,470
    assert.equal(doc.totalSalesAmount, 20000);
    assert.equal(doc.totalDiscountAmount, 1000);
    assert.equal(doc.netAmount, 19000);
    assert.equal(doc.totalAmount, 21470);

    const validation = validateEtaInvoice(doc);
    assert.equal(validation.valid, true);
    assert.equal(validation.issues.length, 0);
  });

  it('canonicalizes ETA JSON excluding top-level signatures', () => {
    const doc = buildEtaInvoice(sampleEtaInput);
    const unsignedDigest = computeEtaCanonicalHash(doc);
    const signedDoc = {
      ...doc,
      signatures: [{ signatureType: 'I', value: 'MOCK_CADES_BES_SIGNATURE' }]
    };
    const signedDigest = computeEtaCanonicalHash(signedDoc);

    assert.equal(unsignedDigest.sha256Hex, signedDigest.sha256Hex);
    assert.match(unsignedDigest.canonicalString, /"INVOICELINES""INVOICELINES"/);
    assert.equal(unsignedDigest.sha256Hex.length, 64);
  });

  it('flags invalid RIN, missing credit note reference, and tampered totalAmount', () => {
    const badDoc = {
      ...buildEtaInvoice(sampleEtaInput),
      documentType: 'C',
      totalAmount: 999999
    };
    badDoc.issuer = { ...badDoc.issuer, id: '123' };

    const check = validateEtaInvoice(badDoc);
    assert.equal(check.valid, false);
    const codes = check.issues.map((i) => i.code);
    assert.ok(codes.includes('ETA-ISSUER-RIN'));
    assert.ok(codes.includes('ETA-NOTE-REF'));
    assert.ok(codes.includes('ETA-TOTAL-AMOUNT-MISMATCH'));
  });

  it('builds Egypt ETA e-Receipt v1.2 with deterministic 64-hex SHA-256 UUID', () => {
    const receipt = buildEtaReceipt({
      dateTimeIssued: '2026-12-22T16:20:00Z',
      receiptNumber: 'RCPT-001',
      seller: {
        rin: '310492881',
        companyTradeName: 'صيدلية الشفاء',
        branchCode: '0',
        deviceSerialNumber: 'POS-99',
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
          description: 'مستلزمات طبية',
          itemType: 'EGS',
          itemCode: 'EG-310492881-MED10',
          quantity: 2,
          unitPriceEgp: 150,
          vatRate: 14
        }
      ]
    });

    assert.equal(receipt.totalAmount, 342);
    assert.match(receipt.header.uuid, /^[0-9a-f]{64}$/);
    assert.equal(computeEtaReceiptUuid(receipt), receipt.header.uuid);
  });
});

describe('Saudi ZATCA TLV QR, W3C C14N 1.1, UBL 2.1, and BR-KSA Validation', () => {
  it('encodes and decodes Phase 1 and Phase 2 TLV QR codes (including BER-TLV >127B tags)', () => {
    const largeSig = new Uint8Array(140).fill(0xab);
    const qrB64 = encodeZatcaQrBase64({
      sellerName: 'شركة النظم المتقدمة',
      vatNumber: '300000000000003',
      timestamp: '2026-12-22T14:30:00Z',
      totalWithVat: 1150,
      vatTotal: 150,
      xmlHashBase64: 'dGVzdGhhc2g=',
      ecdsaSignature: largeSig
    });

    const decoded = decodeZatcaQrBase64(qrB64);
    assert.equal(decoded.isPhase2, true);
    assert.equal(decoded.sellerName, 'شركة النظم المتقدمة');
    assert.equal(decoded.vatNumber, '300000000000003');
    assert.equal(decoded.totalWithVat, '1150.00');
    assert.equal(decoded.vatTotal, '150.00');
    assert.equal(decoded.xmlHashBase64, 'dGVzdGhhc2g=');
    assert.equal(decoded.tags.find((t) => t.tag === 7)?.length, 140);
  });

  it('produces identical W3C C14N 1.1 SHA-256 hash before and after embedding QR, Signature, and UBLExtensions (BT-31)', () => {
    const input = {
      id: 'INV-2026-0042',
      uuid: '8e6000cf-1a98-4174-b3e7-b5d5954bc10d',
      issueDate: '2026-12-22',
      issueTime: '14:30:00',
      kind: 'invoice',
      subtype: 'standard',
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
        name: 'مؤسسة الخليج للتجارة',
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
        { name: 'ترخيص نظام محاسبة', quantity: 2, unitPrice: 2500, vatRate: 15, taxCategory: 'S' }
      ]
    };

    const validation = validateZatcaInvoice(input);
    assert.equal(validation.valid, true);

    const built = buildZatcaUblXml(input);
    assert.equal(built.totals.payableAmount, 5750);
    assert.equal(built.totals.vatAmount, 750);

    // Re-hashing the final XML (which now contains the embedded QR AdditionalDocumentReference)
    // MUST yield the exact same BT-31 SHA-256 hash!
    const rehashed = canonicalizeAndHashZatcaXml(built.xml);
    assert.equal(rehashed.xmlHashBase64, built.xmlHashBase64);

    // Injecting UBLExtensions and root Signature must also be stripped by BT-31:
    const signedXml = built.xml.replace(
      '<cbc:ProfileID>',
      '<ext:UBLExtensions xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"><ext:UBLExtension/></ext:UBLExtensions><cac:Signature><cbc:ID>urn:oasis:names:specification:ubl:signature:Invoice</cbc:ID></cac:Signature><cbc:ProfileID>'
    );
    assert.equal(canonicalizeAndHashZatcaXml(signedXml).xmlHashBase64, built.xmlHashBase64);
  });

  it('catches BR-KSA validation errors on invalid VAT numbers and missing credit note references', () => {
    const res = validateZatcaInvoice({
      id: 'CN-1',
      uuid: 'not-a-uuid',
      issueDate: '2026-12-22',
      issueTime: '14:30:00',
      kind: 'credit_note',
      subtype: 'standard',
      invoiceCounterValue: 0,
      supplier: {
        name: 'Test',
        vatNumber: '123456789012345',
        address: {
          street: 'St',
          buildingNumber: '12',
          district: 'D',
          city: 'Riyadh',
          postalCode: '122'
        }
      },
      lines: []
    });

    assert.equal(res.valid, false);
    const codes = res.issues.map((i) => i.code);
    assert.ok(codes.includes('BR-KSA-03'));
    assert.ok(codes.includes('BR-KSA-33'));
    assert.ok(codes.includes('BR-KSA-39'));
    assert.ok(codes.includes('BR-KSA-44'));
    assert.ok(codes.includes('BR-KSA-56'));
  });
});

describe('CommonJS Dual-Export Compatibility', () => {
  it('exposes identical functions via CommonJS require()', () => {
    assert.equal(typeof cjsPkg.buildEtaInvoice, 'function');
    assert.equal(typeof cjsPkg.buildZatcaUblXml, 'function');
    assert.equal(cjsPkg. canonicalizeEtaDocument({ a: 1 }), canonicalizeEtaDocument({ a: 1 }));
  });
});
