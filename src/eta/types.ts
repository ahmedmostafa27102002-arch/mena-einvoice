export type EtaPartyType = 'B' | 'P' | 'F';
export type EtaDocumentType = 'I' | 'C' | 'D';
export type EtaItemCodeType = 'EGS' | 'GS1';
export type EtaTaxCategory = 'T1' | 'T2' | 'T3' | 'T4' | string;

export interface EtaAddress {
  branchID?: string;
  country: string;
  governate: string;
  regionCity: string;
  street: string;
  buildingNumber: string;
  postalCode?: string;
}

export interface EtaParty {
  type: EtaPartyType;
  id: string;
  name: string;
  address: EtaAddress;
}

export interface EtaTaxInput {
  taxType: EtaTaxCategory;
  subType: string;
  rate: number;
}

export interface EtaTaxableItem {
  taxType: EtaTaxCategory;
  amount: number;
  subType: string;
  rate: number;
}

export interface EtaInvoiceLineInput {
  description: string;
  itemType: EtaItemCodeType;
  itemCode: string;
  unitType?: string;
  internalCode?: string;
  quantity: number;
  unitPriceEgp: number;
  discountRate?: number;
  vatRate?: number;
  whtRate?: number;
  taxes?: EtaTaxInput[];
}

export interface EtaInvoiceInput {
  issuer: EtaParty;
  receiver: EtaParty;
  documentType?: EtaDocumentType;
  documentTypeVersion?: '1.0' | '0.9';
  dateTimeIssued: string;
  taxpayerActivityCode: string;
  internalID: string;
  references?: string[];
  extraDiscountAmount?: number;
  lines: EtaInvoiceLineInput[];
}

export interface EtaInvoiceLine {
  description: string;
  itemType: EtaItemCodeType;
  itemCode: string;
  unitType: string;
  quantity: number;
  internalCode: string;
  salesTotal: number;
  total: number;
  valueDifference: number;
  totalTaxableFees: number;
  netTotal: number;
  itemsDiscount: number;
  unitValue: {
    currencySold: 'EGP';
    amountEGP: number;
  };
  discount: {
    rate: number;
    amount: number;
  };
  taxableItems: EtaTaxableItem[];
}

export interface EtaInvoiceDocument {
  issuer: EtaParty;
  receiver: EtaParty;
  documentType: EtaDocumentType;
  documentTypeVersion: '1.0' | '0.9';
  dateTimeIssued: string;
  taxpayerActivityCode: string;
  internalID: string;
  references?: string[];
  invoiceLines: EtaInvoiceLine[];
  totalDiscountAmount: number;
  totalSalesAmount: number;
  netAmount: number;
  taxTotals: Array<{ taxType: string; amount: number }>;
  totalAmount: number;
  extraDiscountAmount: number;
  totalItemsDiscountAmount: number;
  signatures?: Array<{ signatureType: 'I' | 'S'; value: string }>;
}

export interface EtaReceiptInput {
  dateTimeIssued: string;
  receiptNumber: string;
  previousUUID?: string;
  currency?: string;
  receiptType?: 'S' | 'R';
  seller: {
    rin: string;
    companyTradeName: string;
    branchCode: string;
    deviceSerialNumber: string;
    activityCode: string;
    branchAddress: EtaAddress;
  };
  buyer?: {
    type: EtaPartyType;
    id?: string;
    name?: string;
  };
  paymentMethod?: 'C' | 'V' | 'CC' | string;
  lines: EtaInvoiceLineInput[];
}

export interface EtaReceiptDocument {
  header: {
    dateTimeIssued: string;
    receiptNumber: string;
    uuid: string;
    previousUUID: string;
    referenceOldUUID: string;
    currency: string;
    exchangeRate: number;
  };
  documentType: {
    receiptType: 'S' | 'R';
    typeVersion: '1.2';
  };
  seller: EtaReceiptInput['seller'];
  buyer: {
    type: EtaPartyType;
    id: string;
    name: string;
  };
  itemData: Array<{
    internalCode: string;
    description: string;
    itemType: EtaItemCodeType;
    itemCode: string;
    unitType: string;
    quantity: number;
    unitPrice: number;
    netSale: number;
    totalSale: number;
    total: number;
    taxableItems: EtaTaxableItem[];
  }>;
  totalSales: number;
  totalCommercialDiscount: number;
  netAmount: number;
  taxTotals: Array<{ taxType: string; amount: number }>;
  totalAmount: number;
  paymentMethod: string;
}
