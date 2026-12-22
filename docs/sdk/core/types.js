/**
 * Shared financial rounding & validation types across MENA e-invoicing authorities.
 */
export function round2(value) {
    if (!Number.isFinite(value))
        return 0;
    return Math.round((value + Number.EPSILON) * 100) / 100;
}
export function round5(value) {
    if (!Number.isFinite(value))
        return 0;
    return Math.round((value + Number.EPSILON) * 100000) / 100000;
}
//# sourceMappingURL=types.js.map