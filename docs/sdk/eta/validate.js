import { round2 } from '../core/types.js';
const RIN_REGEX = /^\d{9}$/;
const NATIONAL_ID_REGEX = /^\d{14}$/;
const EGS_CODE_REGEX = /^EG-\d{9}-[A-Za-z0-9_-]+$/;
const ISO_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/**
 * Validates an Egypt ETA e-Invoice v1.0 document against portal schema, tax registration, and mathematical rules.
 */
export function validateEtaInvoice(doc) {
    const issues = [];
    if (!doc.issuer?.id || !RIN_REGEX.test(doc.issuer.id)) {
        issues.push({
            code: 'ETA-ISSUER-RIN',
            field: 'issuer.id',
            message: 'Issuer Tax Registration Number (RIN) must be exactly 9 digits.',
            severity: 'error'
        });
    }
    if (!doc.issuer?.name?.trim()) {
        issues.push({
            code: 'ETA-ISSUER-NAME',
            field: 'issuer.name',
            message: 'Issuer legal name is required.',
            severity: 'error'
        });
    }
    if (doc.receiver?.type === 'B' && (!doc.receiver.id || !RIN_REGEX.test(doc.receiver.id))) {
        issues.push({
            code: 'ETA-RECEIVER-RIN',
            field: 'receiver.id',
            message: 'Business receiver (type "B") must have a 9-digit Egyptian RIN.',
            severity: 'error'
        });
    }
    if (doc.receiver?.type === 'P' &&
        (doc.totalAmount ?? 0) >= 50000 &&
        (!doc.receiver.id || !NATIONAL_ID_REGEX.test(doc.receiver.id))) {
        issues.push({
            code: 'ETA-RECEIVER-NID',
            field: 'receiver.id',
            message: 'Person receiver (type "P") with invoice total >= 50,000 EGP requires a 14-digit National ID.',
            severity: 'error'
        });
    }
    if (!doc.dateTimeIssued || !ISO_UTC_REGEX.test(doc.dateTimeIssued)) {
        issues.push({
            code: 'ETA-DATETIME-UTC',
            field: 'dateTimeIssued',
            message: 'dateTimeIssued must be in ISO-8601 UTC format ending with "Z" (e.g. 2026-12-22T12:00:00Z).',
            severity: 'error'
        });
    }
    if (!doc.taxpayerActivityCode || !/^\d{4}$/.test(doc.taxpayerActivityCode)) {
        issues.push({
            code: 'ETA-ACTIVITY-CODE',
            field: 'taxpayerActivityCode',
            message: 'taxpayerActivityCode must be a 4-digit activity code.',
            severity: 'error'
        });
    }
    if ((doc.documentType === 'C' || doc.documentType === 'D') &&
        (!Array.isArray(doc.references) || doc.references.length === 0)) {
        issues.push({
            code: 'ETA-NOTE-REF',
            field: 'references',
            message: 'Credit ("C") and Debit ("D") notes must reference at least one original invoice UUID.',
            severity: 'error'
        });
    }
    if (!Array.isArray(doc.invoiceLines) || doc.invoiceLines.length === 0) {
        issues.push({
            code: 'ETA-LINES-EMPTY',
            field: 'invoiceLines',
            message: 'Invoice must contain at least one invoice line.',
            severity: 'error'
        });
    }
    else {
        let computedSales = 0;
        let computedNet = 0;
        doc.invoiceLines.forEach((line, idx) => {
            if (line.itemType === 'EGS' && !EGS_CODE_REGEX.test(line.itemCode)) {
                issues.push({
                    code: 'ETA-EGS-FORMAT',
                    field: `invoiceLines[${idx}].itemCode`,
                    message: `EGS itemCode "${line.itemCode}" must follow "EG-<9-digit-RIN>-<codePart>".`,
                    severity: 'error'
                });
            }
            if (!(line.quantity > 0)) {
                issues.push({
                    code: 'ETA-LINE-QTY',
                    field: `invoiceLines[${idx}].quantity`,
                    message: 'Line quantity must be greater than zero.',
                    severity: 'error'
                });
            }
            const expectedSales = round2(line.quantity * (line.unitValue?.amountEGP ?? 0));
            if (Math.abs(round2(line.salesTotal) - expectedSales) > 0.01) {
                issues.push({
                    code: 'ETA-LINE-SALES-MATH',
                    field: `invoiceLines[${idx}].salesTotal`,
                    message: `salesTotal (${line.salesTotal}) does not equal quantity * amountEGP (${expectedSales}).`,
                    severity: 'error'
                });
            }
            computedSales = round2(computedSales + line.salesTotal);
            computedNet = round2(computedNet + line.netTotal);
        });
        if (typeof doc.totalSalesAmount === 'number' && Math.abs(round2(doc.totalSalesAmount) - computedSales) > 0.01) {
            issues.push({
                code: 'ETA-TOTAL-SALES-MISMATCH',
                field: 'totalSalesAmount',
                message: `totalSalesAmount (${doc.totalSalesAmount}) does not match sum of line salesTotal (${computedSales}).`,
                severity: 'error'
            });
        }
        if (typeof doc.netAmount === 'number' && Math.abs(round2(doc.netAmount) - computedNet) > 0.01) {
            issues.push({
                code: 'ETA-NET-AMOUNT-MISMATCH',
                field: 'netAmount',
                message: `netAmount (${doc.netAmount}) does not match sum of line netTotal (${computedNet}).`,
                severity: 'error'
            });
        }
        let plusTax = 0;
        let whtTax = 0;
        for (const t of doc.taxTotals ?? []) {
            if (t.taxType === 'T4')
                whtTax = round2(whtTax + t.amount);
            else
                plusTax = round2(plusTax + t.amount);
        }
        const expectedTotal = round2(computedNet + plusTax - whtTax - round2(doc.extraDiscountAmount ?? 0));
        if (typeof doc.totalAmount === 'number' && Math.abs(round2(doc.totalAmount) - expectedTotal) > 0.01) {
            issues.push({
                code: 'ETA-TOTAL-AMOUNT-MISMATCH',
                field: 'totalAmount',
                message: `totalAmount (${doc.totalAmount}) does not reconcile with netAmount + taxes - WHT - extraDiscount (${expectedTotal}).`,
                severity: 'error'
            });
        }
    }
    return {
        valid: issues.every((i) => i.severity !== 'error'),
        authority: 'EG-ETA',
        issues
    };
}
//# sourceMappingURL=validate.js.map