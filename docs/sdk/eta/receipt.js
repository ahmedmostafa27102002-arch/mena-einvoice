import { sha256Hex } from '../core/crypto.js';
import { round2 } from '../core/types.js';
import { canonicalizeEtaDocument } from './canonicalize.js';
import { computeEtaLineTaxes } from './invoice.js';
/**
 * Computes the official 64-character hex SHA-256 UUID for an Egypt ETA e-Receipt v1.2
 * by setting `header.uuid` to `""`, canonicalizing per ETA rules, and hashing UTF-8 bytes.
 */
export function computeEtaReceiptUuid(receipt) {
    const clone = {
        ...receipt,
        header: {
            ...receipt.header,
            uuid: ''
        }
    };
    const canonical = canonicalizeEtaDocument(clone);
    return sha256Hex(canonical);
}
/**
 * Builds an official Egypt ETA B2C e-Receipt v1.2 document and populates `header.uuid`.
 */
export function buildEtaReceipt(input) {
    let totalSales = 0;
    let totalCommercialDiscount = 0;
    let netAmount = 0;
    const taxTotalsMap = new Map();
    const itemData = input.lines.map((line, idx) => {
        const quantity = round2(line.quantity);
        const unitPrice = round2(line.unitPriceEgp);
        const discountRate = round2(line.discountRate ?? 0);
        const totalSale = round2(quantity * unitPrice);
        const discountAmt = round2(totalSale * (discountRate / 100));
        const netSale = round2(totalSale - discountAmt);
        const { taxableItems, vatPlusFees, whtAmount } = computeEtaLineTaxes(netSale, line);
        for (const item of taxableItems) {
            taxTotalsMap.set(item.taxType, round2((taxTotalsMap.get(item.taxType) ?? 0) + item.amount));
        }
        const total = round2(netSale + vatPlusFees - whtAmount);
        totalSales = round2(totalSales + totalSale);
        totalCommercialDiscount = round2(totalCommercialDiscount + discountAmt);
        netAmount = round2(netAmount + netSale);
        return {
            internalCode: line.internalCode ?? `ITEM-${idx + 1}`,
            description: line.description,
            itemType: line.itemType,
            itemCode: line.itemCode,
            unitType: line.unitType ?? 'EA',
            quantity,
            unitPrice,
            netSale,
            totalSale,
            total,
            taxableItems
        };
    });
    const taxTotals = Array.from(taxTotalsMap.entries()).map(([taxType, amount]) => ({
        taxType,
        amount
    }));
    let positiveTaxes = 0;
    let withholding = 0;
    for (const t of taxTotals) {
        if (t.taxType === 'T4')
            withholding = round2(withholding + t.amount);
        else
            positiveTaxes = round2(positiveTaxes + t.amount);
    }
    const totalAmount = round2(netAmount + positiveTaxes - withholding);
    const draft = {
        header: {
            dateTimeIssued: input.dateTimeIssued,
            receiptNumber: input.receiptNumber,
            uuid: '',
            previousUUID: input.previousUUID ?? '',
            referenceOldUUID: '',
            currency: input.currency ?? 'EGP',
            exchangeRate: 0
        },
        documentType: {
            receiptType: input.receiptType ?? 'S',
            typeVersion: '1.2'
        },
        seller: input.seller,
        buyer: {
            type: input.buyer?.type ?? 'P',
            id: input.buyer?.id ?? '',
            name: input.buyer?.name ?? ''
        },
        itemData,
        totalSales,
        totalCommercialDiscount,
        netAmount,
        taxTotals,
        totalAmount,
        paymentMethod: input.paymentMethod ?? 'C'
    };
    draft.header.uuid = computeEtaReceiptUuid(draft);
    return draft;
}
//# sourceMappingURL=receipt.js.map