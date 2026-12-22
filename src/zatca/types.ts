export type ZatcaDocumentKind = 'invoice' | 'credit_note' | 'debit_note';
export type ZatcaInvoiceSubtype = 'standard' | 'simplified';
export type ZatcaTaxCategoryCode = 'S' | 'Z' | 'E' | 'O';

export interface ZatcaAddress {
  street: string;
  buildingNumber: string;
  district: string;
  city: string;
  postalCode: string;
  countryCode?: string;
}

export interface ZatcaParty {
  name: string;
  vatNumber?: string;
  crn?: string;
  address: ZatcaAddress;
}

export interface ZatcaInvoiceLineInput {
  id?: string;
  name: string;
  quantity: number;
  unitCode?: string;
  unitPrice: number;
  discountAmount?: number;
  vatRate?: number;
  taxCategory?: ZatcaTaxCategoryCode;
  taxExemptionReasonCode?: string;
  taxExemptionReason?: string;
}

export interface ZatcaInvoiceInput {
  id: string;
  uuid: string;
  issueDate: string;
  issueTime: string;
  kind?: ZatcaDocumentKind;
  subtype?: ZatcaInvoiceSubtype;
  currency?: string;
  invoiceCounterValue: number;
  previousInvoiceHash?: string;
  billingReferenceId?: string;
  supplier: ZatcaParty & { vatNumber: string };
  customer?: ZatcaParty;
  lines: ZatcaInvoiceLineInput[];
}

export interface ZatcaQrPayload {
  sellerName: string;
  vatNumber: string;
  timestamp: string;
  totalWithVat: number | string;
  vatTotal: number | string;
  xmlHashBase64?: string;
  ecdsaSignature?: Uint8Array | string;
  publicKey?: Uint8Array | string;
  certificateSignature?: Uint8Array | string;
}

export interface ZatcaDecodedQrTag {
  tag: number;
  length: number;
  utf8Value: string;
  hexValue: string;
}

export interface ZatcaDecodedQrResult {
  tags: ZatcaDecodedQrTag[];
  sellerName?: string;
  vatNumber?: string;
  timestamp?: string;
  totalWithVat?: string;
  vatTotal?: string;
  xmlHashBase64?: string;
  ecdsaSignatureHex?: string;
  publicKeyHex?: string;
  certificateSignatureHex?: string;
  isPhase2: boolean;
}

export interface ZatcaBuiltInvoice {
  xml: string;
  canonicalXml: string;
  xmlHashBase64: string;
  qrBase64: string;
  totals: {
    lineExtensionAmount: number;
    allowanceTotalAmount: number;
    taxExclusiveAmount: number;
    vatAmount: number;
    taxInclusiveAmount: number;
    payableAmount: number;
  };
}
