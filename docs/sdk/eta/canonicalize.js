import { sha256Hex } from '../core/crypto.js';
/**
 * Official Egyptian Tax Authority (ETA) Canonical JSON Document Serialization.
 *
 * Specification rules:
 * 1. Top-level `signatures` key is excluded from serialization.
 * 2. Object property names are uppercased and enclosed in double quotes (`"KEY"`).
 * 3. Simple values (string, number, boolean) are converted to string and enclosed in double quotes (`"val"`).
 * 4. For array properties, the array property name is emitted once, and then emitted again before each element.
 */
export function canonicalizeEtaDocument(value) {
    if (value === null || value === undefined) {
        return '';
    }
    if (typeof value !== 'object') {
        return `"${String(value)}"`;
    }
    if (Array.isArray(value)) {
        return value.map((item) => canonicalizeEtaDocument(item)).join('');
    }
    const record = value;
    let output = '';
    for (const key of Object.keys(record)) {
        if (key.toLowerCase() === 'signatures') {
            continue;
        }
        const val = record[key];
        if (val === undefined || val === null) {
            continue;
        }
        const upperKey = `"${key.toUpperCase()}"`;
        if (Array.isArray(val)) {
            output += upperKey;
            for (const elem of val) {
                output += upperKey + canonicalizeEtaDocument(elem);
            }
        }
        else if (typeof val === 'object') {
            output += upperKey + canonicalizeEtaDocument(val);
        }
        else {
            output += upperKey + `"${String(val)}"`;
        }
    }
    return output;
}
export function computeEtaCanonicalHash(document) {
    const canonicalString = canonicalizeEtaDocument(document);
    return {
        canonicalString,
        sha256Hex: sha256Hex(canonicalString)
    };
}
//# sourceMappingURL=canonicalize.js.map