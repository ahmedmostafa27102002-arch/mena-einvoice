import { round2 } from '../core/types.js';
export function computeEtaLineTaxes(lineNet, line) {
    const rawTaxes = Array.isArray(line.taxes) && line.taxes.length > 0
        ? line.taxes
        : [
            {
                taxType: 'T1',
                subType: 'V009',
                rate: line.vatRate ?? 14
            },
            ...(Number(line.whtRate ?? 0) > 0
                ? [
                    {
                        taxType: 'T4',
                        subType: 'W001',
                        rate: Number(line.whtRate)
                    }
                ]
                : [])
        ];
    let lineT2 = 0;
    for (const t of rawTaxes) {
        if (t.taxType === 'T2') {
            lineT2 = round2(lineT2 + round2(lineNet * (round2(t.rate) / 100)));
        }
    }
    let vatPlusFees = 0;
    let whtAmount = 0;
    const taxableItems = rawTaxes.map((t) => {
        const rate = round2(t.rate);
        let amount = 0;
        if (t.taxType === 'T1') {
            amount = round2(round2(lineNet + lineT2) * (rate / 100));
        }
        else {
            amount = round2(lineNet * (rate / 100));
        }
        if (t.taxType === 'T4') {
            whtAmount = round2(whtAmount + amount);
        }
        else {
            vatPlusFees = round2(vatPlusFees + amount);
        }
        return {
            taxType: t.taxType,
            amount,
            subType: t.subType || (t.taxType === 'T4' ? 'W001' : 'V009'),
            rate
        };
    });
    return { taxableItems, vatPlusFees, whtAmount };
}
/**
 * Builds an official Egyptian Tax Authority (ETA) e-Invoice v1.0 document with exact T1/T2/T4 tax reconciliation.
 */
export function buildEtaInvoice(input) {
    let totalSalesAmount = 0;
    let totalDiscountAmount = 0;
    let netAmount = 0;
    const taxTotalsMap = new Map();
    const invoiceLines = input.lines.map((line, index) => {
        const quantity = round2(line.quantity);
        const unitPrice = round2(line.unitPriceEgp);
        const discountRate = round2(line.discountRate ?? 0);
        const salesTotal = round2(quantity * unitPrice);
        const discountAmount = round2(salesTotal * (discountRate / 100));
        const lineNet = round2(salesTotal - discountAmount);
        const { taxableItems, vatPlusFees, whtAmount } = computeEtaLineTaxes(lineNet, line);
        for (const item of taxableItems) {
            const prev = taxTotalsMap.get(item.taxType) ?? 0;
            taxTotalsMap.set(item.taxType, round2(prev + item.amount));
        }
        const lineTotal = round2(lineNet + vatPlusFees - whtAmount);
        totalSalesAmount = round2(totalSalesAmount + salesTotal);
        totalDiscountAmount = round2(totalDiscountAmount + discountAmount);
        netAmount = round2(netAmount + lineNet);
        return {
            description: line.description,
            itemType: line.itemType,
            itemCode: line.itemCode,
            unitType: line.unitType ?? 'EA',
            quantity,
            internalCode: line.internalCode ?? `LINE-${index + 1}`,
            salesTotal,
            total: lineTotal,
            valueDifference: 0,
            totalTaxableFees: 0,
            netTotal: lineNet,
            itemsDiscount: 0,
            unitValue: {
                currencySold: 'EGP',
                amountEGP: unitPrice
            },
            discount: {
                rate: discountRate,
                amount: discountAmount
            },
            taxableItems
        };
    });
    const taxTotals = Array.from(taxTotalsMap.entries()).map(([taxType, amount]) => ({
        taxType,
        amount
    }));
    let positiveTaxes = 0;
    let withholdingTaxes = 0;
    for (const t of taxTotals) {
        if (t.taxType === 'T4') {
            withholdingTaxes = round2(withholdingTaxes + t.amount);
        }
        else {
            positiveTaxes = round2(positiveTaxes + t.amount);
        }
    }
    const extraDiscount = round2(input.extraDiscountAmount ?? 0);
    const totalAmount = round2(netAmount + positiveTaxes - withholdingTaxes - extraDiscount);
    const doc = {
        issuer: {
            address: {
                branchID: input.issuer.address.branchID ?? '0',
                country: input.issuer.address.country,
                governate: input.issuer.address.governate,
                regionCity: input.issuer.address.regionCity,
                street: input.issuer.address.street,
                buildingNumber: input.issuer.address.buildingNumber,
                ...(input.issuer.address.postalCode ? { postalCode: input.issuer.address.postalCode } : {})
            },
            type: input.issuer.type,
            id: input.issuer.id,
            name: input.issuer.name
        },
        receiver: {
            address: {
                country: input.receiver.address.country,
                governate: input.receiver.address.governate,
                regionCity: input.receiver.address.regionCity,
                street: input.receiver.address.street,
                buildingNumber: input.receiver.address.buildingNumber,
                ...(input.receiver.address.postalCode ? { postalCode: input.receiver.address.postalCode } : {})
            },
            type: input.receiver.type,
            id: input.receiver.id,
            name: input.receiver.name
        },
        documentType: input.documentType ?? 'I',
        documentTypeVersion: input.documentTypeVersion ?? '1.0',
        dateTimeIssued: input.dateTimeIssued,
        taxpayerActivityCode: input.taxpayerActivityCode,
        internalID: input.internalID,
        ...(input.references && input.references.length > 0 ? { references: input.references } : {}),
        invoiceLines,
        totalDiscountAmount,
        totalSalesAmount,
        netAmount,
        taxTotals,
        totalAmount,
        extraDiscountAmount: extraDiscount,
        totalItemsDiscountAmount: 0
    };
    return doc;
}
//# sourceMappingURL=invoice.js.map