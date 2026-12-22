const SAUDI_VAT_REGEX = /^3\d{13}3$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}:\d{2}Z?$/;
const SAUDI_POSTAL_REGEX = /^\d{5}$/;
const SAUDI_BUILDING_REGEX = /^\d{4}$/;
/**
 * Validates Saudi ZATCA Phase 2 invoice input against BR-KSA business rules before XML generation.
 */
export function validateZatcaInvoice(input) {
    const issues = [];
    if (!input.uuid || !UUID_REGEX.test(input.uuid)) {
        issues.push({
            code: 'BR-KSA-03',
            field: 'uuid',
            message: 'Invoice UUID must be a valid RFC 4122 UUID.',
            severity: 'error'
        });
    }
    if (!input.issueDate || !DATE_REGEX.test(input.issueDate)) {
        issues.push({
            code: 'BR-KSA-04',
            field: 'issueDate',
            message: 'issueDate must match YYYY-MM-DD.',
            severity: 'error'
        });
    }
    if (!input.issueTime || !TIME_REGEX.test(input.issueTime)) {
        issues.push({
            code: 'BR-KSA-70',
            field: 'issueTime',
            message: 'issueTime must match HH:mm:ss.',
            severity: 'error'
        });
    }
    if (typeof input.invoiceCounterValue !== 'number' ||
        !Number.isInteger(input.invoiceCounterValue) ||
        input.invoiceCounterValue < 1) {
        issues.push({
            code: 'BR-KSA-33',
            field: 'invoiceCounterValue',
            message: 'Invoice Counter Value (ICV) must be a positive integer >= 1.',
            severity: 'error'
        });
    }
    if (!input.supplier?.vatNumber || !SAUDI_VAT_REGEX.test(input.supplier.vatNumber)) {
        issues.push({
            code: 'BR-KSA-39',
            field: 'supplier.vatNumber',
            message: 'Supplier Saudi VAT number must be 15 digits starting and ending with "3".',
            severity: 'error'
        });
    }
    if (!input.supplier?.name?.trim()) {
        issues.push({
            code: 'BR-KSA-08',
            field: 'supplier.name',
            message: 'Supplier legal registration name is required.',
            severity: 'error'
        });
    }
    if ((input.supplier?.address?.countryCode ?? 'SA') === 'SA' &&
        input.supplier?.address) {
        if (!SAUDI_BUILDING_REGEX.test(input.supplier.address.buildingNumber ?? '')) {
            issues.push({
                code: 'BR-KSA-37',
                field: 'supplier.address.buildingNumber',
                message: 'Saudi supplier buildingNumber must be exactly 4 digits.',
                severity: 'error'
            });
        }
        if (!SAUDI_POSTAL_REGEX.test(input.supplier.address.postalCode ?? '')) {
            issues.push({
                code: 'BR-KSA-66',
                field: 'supplier.address.postalCode',
                message: 'Saudi supplier postalCode must be exactly 5 digits.',
                severity: 'error'
            });
        }
    }
    const subtype = input.subtype ?? 'standard';
    if (subtype === 'standard') {
        if (!input.customer?.name?.trim() || !input.customer?.address?.city?.trim()) {
            issues.push({
                code: 'BR-KSA-44',
                field: 'customer',
                message: 'Standard (B2B) tax invoices require customer legal name and postal address.',
                severity: 'error'
            });
        }
        if (input.customer?.vatNumber && !SAUDI_VAT_REGEX.test(input.customer.vatNumber)) {
            issues.push({
                code: 'BR-KSA-46',
                field: 'customer.vatNumber',
                message: 'Customer Saudi VAT number must be 15 digits starting and ending with "3".',
                severity: 'error'
            });
        }
    }
    if ((input.kind === 'credit_note' || input.kind === 'debit_note') && !input.billingReferenceId?.trim()) {
        issues.push({
            code: 'BR-KSA-56',
            field: 'billingReferenceId',
            message: 'Credit and Debit notes must specify billingReferenceId referencing the original invoice.',
            severity: 'error'
        });
    }
    if (!Array.isArray(input.lines) || input.lines.length === 0) {
        issues.push({
            code: 'BR-16',
            field: 'lines',
            message: 'Invoice must contain at least one invoice line.',
            severity: 'error'
        });
    }
    else {
        input.lines.forEach((line, idx) => {
            if (!(line.quantity > 0)) {
                issues.push({
                    code: 'BR-KSA-DEC-01',
                    field: `lines[${idx}].quantity`,
                    message: 'Line quantity must be greater than zero.',
                    severity: 'error'
                });
            }
            if (line.unitPrice < 0) {
                issues.push({
                    code: 'BR-27',
                    field: `lines[${idx}].unitPrice`,
                    message: 'Item net unitPrice cannot be negative.',
                    severity: 'error'
                });
            }
            const cat = line.taxCategory ?? 'S';
            if (cat !== 'S' && !line.taxExemptionReasonCode && !line.taxExemptionReason) {
                issues.push({
                    code: 'BR-KSA-18',
                    field: `lines[${idx}].taxExemptionReasonCode`,
                    message: `Non-standard tax category "${cat}" should specify a ZATCA taxExemptionReasonCode and reason.`,
                    severity: 'warning'
                });
            }
        });
    }
    return {
        valid: issues.every((i) => i.severity !== 'error'),
        authority: 'SA-ZATCA',
        issues
    };
}
//# sourceMappingURL=validate.js.map