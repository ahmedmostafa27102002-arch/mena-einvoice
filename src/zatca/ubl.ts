import { bytesToBase64, sha256Hex, utf8ToBytes } from '../core/crypto.js';
import { round2 } from '../core/types.js';
import { canonicalizeAndHashZatcaXml } from './c14n.js';
import { encodeZatcaQrBase64 } from './tlv.js';
import type {
  ZatcaBuiltInvoice,
  ZatcaInvoiceInput,
  ZatcaTaxCategoryCode
} from './types.js';

/**
 * Official ZATCA Genesis Previous Invoice Hash (BT-99): Base64 of the SHA-256 hex digest of "0" (or binary SHA-256 of "0").
 * ZATCA specifies SHA-256("0") encoded in Base64: `NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODU3NmE0ZTM4ZDE4OTUxNDhhNWVjMDE3NDgzMzFhOTU3NDljZj...`
 * Specifically, ZATCA SDK uses Base64(UTF8(SHA256_HEX("0"))).
 */
export const ZATCA_GENESIS_PIH_BASE64: string = bytesToBase64(utf8ToBytes(sha256Hex('0')));

function esc(val: string | number | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveTypeCode(kind: ZatcaInvoiceInput['kind']): '388' | '381' | '383' {
  if (kind === 'credit_note') return '381';
  if (kind === 'debit_note') return '383';
  return '388';
}

/**
 * Builds a complete Saudi ZATCA Phase 2 UBL 2.1 XML document, computes its W3C C14N 1.1 SHA-256 Base64 hash,
 * generates the Fatoora TLV Base64 QR code, and embeds the QR `AdditionalDocumentReference` into the final XML.
 */
export function buildZatcaUblXml(input: ZatcaInvoiceInput): ZatcaBuiltInvoice {
  const currency = input.currency ?? 'SAR';
  const typeCode = resolveTypeCode(input.kind);
  const subtypeAttr = input.subtype === 'simplified' ? '0200000' : '0100000';
  const pih = input.previousInvoiceHash ?? ZATCA_GENESIS_PIH_BASE64;

  let lineExtensionTotal = 0;
  let vatTotal = 0;
  const subtotalsMap = new Map<
    string,
    {
      category: ZatcaTaxCategoryCode;
      rate: number;
      taxableAmount: number;
      taxAmount: number;
      exemptionReasonCode?: string;
      exemptionReason?: string;
    }
  >();

  const linesXml = input.lines
    .map((line, index) => {
      const lineId = line.id ?? String(index + 1);
      const qty = round2(line.quantity);
      const unitPrice = round2(line.unitPrice);
      const discount = round2(line.discountAmount ?? 0);
      const category: ZatcaTaxCategoryCode = line.taxCategory ?? 'S';
      const vatRate = category === 'S' ? round2(line.vatRate ?? 15) : 0;

      const lineNet = round2(qty * unitPrice - discount);
      const lineVat = round2(lineNet * (vatRate / 100));
      const lineGross = round2(lineNet + lineVat);

      lineExtensionTotal = round2(lineExtensionTotal + lineNet);
      vatTotal = round2(vatTotal + lineVat);

      const groupKey = `${category}:${vatRate.toFixed(2)}`;
      const existing = subtotalsMap.get(groupKey);
      if (existing) {
        existing.taxableAmount = round2(existing.taxableAmount + lineNet);
        existing.taxAmount = round2(existing.taxAmount + lineVat);
      } else {
        subtotalsMap.set(groupKey, {
          category,
          rate: vatRate,
          taxableAmount: lineNet,
          taxAmount: lineVat,
          exemptionReasonCode: line.taxExemptionReasonCode,
          exemptionReason: line.taxExemptionReason
        });
      }

      const allowanceXml =
        discount > 0
          ? `
    <cac:AllowanceCharge>
      <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
      <cbc:AllowanceChargeReason>discount</cbc:AllowanceChargeReason>
      <cbc:Amount currencyID="${esc(currency)}">${discount.toFixed(2)}</cbc:Amount>
    </cac:AllowanceCharge>`
          : '';

      return `
  <cac:InvoiceLine>
    <cbc:ID>${esc(lineId)}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${esc(line.unitCode ?? 'PCE')}">${qty.toFixed(2)}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${esc(currency)}">${lineNet.toFixed(2)}</cbc:LineExtensionAmount>${allowanceXml}
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${esc(currency)}">${lineVat.toFixed(2)}</cbc:TaxAmount>
      <cbc:RoundingAmount currencyID="${esc(currency)}">${lineGross.toFixed(2)}</cbc:RoundingAmount>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Name>${esc(line.name)}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>${category}</cbc:ID>
        <cbc:Percent>${vatRate.toFixed(2)}</cbc:Percent>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${esc(currency)}">${unitPrice.toFixed(2)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`;
    })
    .join('');

  const taxInclusiveAmount = round2(lineExtensionTotal + vatTotal);

  const taxSubtotalsXml = Array.from(subtotalsMap.values())
    .map((sub) => {
      const exemptionXml =
        sub.category !== 'S' && (sub.exemptionReasonCode || sub.exemptionReason)
          ? `${
              sub.exemptionReasonCode
                ? `\n        <cbc:TaxExemptionReasonCode>${esc(sub.exemptionReasonCode)}</cbc:TaxExemptionReasonCode>`
                : ''
            }${
              sub.exemptionReason
                ? `\n        <cbc:TaxExemptionReason>${esc(sub.exemptionReason)}</cbc:TaxExemptionReason>`
                : ''
            }`
          : '';

      return `
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${esc(currency)}">${sub.taxableAmount.toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${esc(currency)}">${sub.taxAmount.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>${sub.category}</cbc:ID>
        <cbc:Percent>${sub.rate.toFixed(2)}</cbc:Percent>${exemptionXml}
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>`;
    })
    .join('');

  const billingRefXml = input.billingReferenceId
    ? `
  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${esc(input.billingReferenceId)}</cbc:ID>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>`
    : '';

  const customerPartyXml = input.customer
    ? `
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PostalAddress>
        <cbc:StreetName>${esc(input.customer.address.street)}</cbc:StreetName>
        <cbc:BuildingNumber>${esc(input.customer.address.buildingNumber)}</cbc:BuildingNumber>
        <cbc:CitySubdivisionName>${esc(input.customer.address.district)}</cbc:CitySubdivisionName>
        <cbc:CityName>${esc(input.customer.address.city)}</cbc:CityName>
        <cbc:PostalZone>${esc(input.customer.address.postalCode)}</cbc:PostalZone>
        <cac:Country>
          <cbc:IdentificationCode>${esc(input.customer.address.countryCode ?? 'SA')}</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>${
        input.customer.vatNumber
          ? `
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(input.customer.vatNumber)}</cbc:CompanyID>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>`
          : ''
      }
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${esc(input.customer.name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>`
    : `
  <cac:AccountingCustomerParty>
    <cac:Party/>
  </cac:AccountingCustomerParty>`;

  const buildXmlWithQr = (qrValue?: string): string => {
    const qrRefXml = qrValue
      ? `
  <cac:AdditionalDocumentReference>
    <cbc:ID>QR</cbc:ID>
    <cac:Attachment>
      <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${qrValue}</cbc:EmbeddedDocumentBinaryObject>
    </cac:Attachment>
  </cac:AdditionalDocumentReference>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ProfileID>reporting:1.0</cbc:ProfileID>
  <cbc:ID>${esc(input.id)}</cbc:ID>
  <cbc:UUID>${esc(input.uuid)}</cbc:UUID>
  <cbc:IssueDate>${esc(input.issueDate)}</cbc:IssueDate>
  <cbc:IssueTime>${esc(input.issueTime)}</cbc:IssueTime>
  <cbc:InvoiceTypeCode name="${subtypeAttr}">${typeCode}</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${esc(currency)}</cbc:DocumentCurrencyCode>
  <cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>${billingRefXml}
  <cac:AdditionalDocumentReference>
    <cbc:ID>ICV</cbc:ID>
    <cbc:UUID>${esc(input.invoiceCounterValue)}</cbc:UUID>
  </cac:AdditionalDocumentReference>
  <cac:AdditionalDocumentReference>
    <cbc:ID>PIH</cbc:ID>
    <cac:Attachment>
      <cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${esc(pih)}</cbc:EmbeddedDocumentBinaryObject>
    </cac:Attachment>
  </cac:AdditionalDocumentReference>${qrRefXml}
  <cac:AccountingSupplierParty>
    <cac:Party>${
      input.supplier.crn
        ? `
      <cac:PartyIdentification>
        <cbc:ID schemeID="CRN">${esc(input.supplier.crn)}</cbc:ID>
      </cac:PartyIdentification>`
        : ''
    }
      <cac:PostalAddress>
        <cbc:StreetName>${esc(input.supplier.address.street)}</cbc:StreetName>
        <cbc:BuildingNumber>${esc(input.supplier.address.buildingNumber)}</cbc:BuildingNumber>
        <cbc:CitySubdivisionName>${esc(input.supplier.address.district)}</cbc:CitySubdivisionName>
        <cbc:CityName>${esc(input.supplier.address.city)}</cbc:CityName>
        <cbc:PostalZone>${esc(input.supplier.address.postalCode)}</cbc:PostalZone>
        <cac:Country>
          <cbc:IdentificationCode>${esc(input.supplier.address.countryCode ?? 'SA')}</cbc:IdentificationCode>
        </cac:Country>
      </cac:PostalAddress>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${esc(input.supplier.vatNumber)}</cbc:CompanyID>
        <cac:TaxScheme>
          <cbc:ID>VAT</cbc:ID>
        </cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${esc(input.supplier.name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>${customerPartyXml}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="SAR">${vatTotal.toFixed(2)}</cbc:TaxAmount>
  </cac:TaxTotal>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${esc(currency)}">${vatTotal.toFixed(2)}</cbc:TaxAmount>${taxSubtotalsXml}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${esc(currency)}">${lineExtensionTotal.toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${esc(currency)}">${lineExtensionTotal.toFixed(2)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${esc(currency)}">${taxInclusiveAmount.toFixed(2)}</cbc:TaxInclusiveAmount>
    <cbc:AllowanceTotalAmount currencyID="${esc(currency)}">0.00</cbc:AllowanceTotalAmount>
    <cbc:PayableAmount currencyID="${esc(currency)}">${taxInclusiveAmount.toFixed(2)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>${linesXml}
</Invoice>`;
  };

  const unsignedXml = buildXmlWithQr();
  const { canonicalXml, xmlHashBase64 } = canonicalizeAndHashZatcaXml(unsignedXml);

  const cleanTime = input.issueTime.replace(/Z$/i, '');
  const timestamp = `${input.issueDate}T${cleanTime}Z`;

  const qrBase64 = encodeZatcaQrBase64({
    sellerName: input.supplier.name,
    vatNumber: input.supplier.vatNumber,
    timestamp,
    totalWithVat: taxInclusiveAmount,
    vatTotal,
    xmlHashBase64
  });

  const finalXml = buildXmlWithQr(qrBase64);

  return {
    xml: finalXml,
    canonicalXml,
    xmlHashBase64,
    qrBase64,
    totals: {
      lineExtensionAmount: lineExtensionTotal,
      allowanceTotalAmount: 0,
      taxExclusiveAmount: lineExtensionTotal,
      vatAmount: vatTotal,
      taxInclusiveAmount,
      payableAmount: taxInclusiveAmount
    }
  };
}
