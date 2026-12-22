import { base64ToBytes, bytesToBase64, bytesToHex, bytesToUtf8, utf8ToBytes } from '../core/crypto.js';
import { round2 } from '../core/types.js';
function encodeBerLength(len) {
    if (len < 0 || len > 0xffff) {
        throw new RangeError(`TLV value length out of range: ${len}`);
    }
    if (len <= 0x7f) {
        return new Uint8Array([len]);
    }
    if (len <= 0xff) {
        return new Uint8Array([0x81, len]);
    }
    return new Uint8Array([0x82, (len >>> 8) & 0xff, len & 0xff]);
}
function encodeTlvField(tag, value) {
    const valBytes = typeof value === 'string' ? utf8ToBytes(value) : value;
    const lenBytes = encodeBerLength(valBytes.length);
    const out = new Uint8Array(1 + lenBytes.length + valBytes.length);
    out[0] = tag & 0xff;
    out.set(lenBytes, 1);
    out.set(valBytes, 1 + lenBytes.length);
    return out;
}
function formatAmount(val) {
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) {
        throw new Error(`Invalid ZATCA QR monetary amount: ${String(val)}`);
    }
    return round2(num).toFixed(2);
}
/**
 * Encodes a Saudi ZATCA (Fatoora) Phase 1 (Tags 1-5) or Phase 2 (Tags 1-9) TLV payload into Base64.
 * Supports multi-byte UTF-8 Arabic seller names and BER-TLV lengths (> 127 bytes) for cryptographic stamps.
 */
export function encodeZatcaQrBase64(payload) {
    const chunks = [
        encodeTlvField(1, payload.sellerName),
        encodeTlvField(2, payload.vatNumber),
        encodeTlvField(3, payload.timestamp),
        encodeTlvField(4, formatAmount(payload.totalWithVat)),
        encodeTlvField(5, formatAmount(payload.vatTotal))
    ];
    if (payload.xmlHashBase64 !== undefined) {
        chunks.push(encodeTlvField(6, payload.xmlHashBase64));
    }
    if (payload.ecdsaSignature !== undefined) {
        chunks.push(encodeTlvField(7, payload.ecdsaSignature));
    }
    if (payload.publicKey !== undefined) {
        chunks.push(encodeTlvField(8, payload.publicKey));
    }
    if (payload.certificateSignature !== undefined) {
        chunks.push(encodeTlvField(9, payload.certificateSignature));
    }
    let totalLength = 0;
    for (const c of chunks)
        totalLength += c.length;
    const merged = new Uint8Array(totalLength);
    let offset = 0;
    for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
    }
    return bytesToBase64(merged);
}
/**
 * Decodes a Base64-encoded ZATCA (Fatoora) TLV QR code into structured Phase 1 & Phase 2 fields.
 */
export function decodeZatcaQrBase64(base64Qr) {
    const bytes = base64ToBytes(base64Qr);
    const tags = [];
    let pos = 0;
    while (pos < bytes.length) {
        const tag = bytes[pos++];
        if (tag === undefined || pos >= bytes.length) {
            throw new Error('Malformed ZATCA TLV stream: unexpected end after tag byte');
        }
        const firstLen = bytes[pos++] ?? 0;
        let length = 0;
        if ((firstLen & 0x80) === 0) {
            length = firstLen;
        }
        else {
            const numBytes = firstLen & 0x7f;
            if (numBytes === 1) {
                if (pos >= bytes.length)
                    throw new Error('Malformed ZATCA TLV length');
                length = bytes[pos++] ?? 0;
            }
            else if (numBytes === 2) {
                if (pos + 1 >= bytes.length)
                    throw new Error('Malformed ZATCA TLV 2-byte length');
                length = ((bytes[pos] ?? 0) << 8) | (bytes[pos + 1] ?? 0);
                pos += 2;
            }
            else {
                throw new Error(`Unsupported TLV length byte count: ${numBytes}`);
            }
        }
        if (pos + length > bytes.length) {
            throw new Error(`Malformed ZATCA TLV stream: tag ${tag} exceeds buffer bounds`);
        }
        const slice = bytes.subarray(pos, pos + length);
        pos += length;
        tags.push({
            tag,
            length,
            utf8Value: bytesToUtf8(slice),
            hexValue: bytesToHex(slice)
        });
    }
    const byTag = new Map();
    for (const t of tags) {
        byTag.set(t.tag, t);
    }
    return {
        tags,
        sellerName: byTag.get(1)?.utf8Value,
        vatNumber: byTag.get(2)?.utf8Value,
        timestamp: byTag.get(3)?.utf8Value,
        totalWithVat: byTag.get(4)?.utf8Value,
        vatTotal: byTag.get(5)?.utf8Value,
        xmlHashBase64: byTag.get(6)?.utf8Value,
        ecdsaSignatureHex: byTag.get(7)?.hexValue,
        publicKeyHex: byTag.get(8)?.hexValue,
        certificateSignatureHex: byTag.get(9)?.hexValue,
        isPhase2: byTag.has(6) || byTag.has(7) || byTag.has(8)
    };
}
//# sourceMappingURL=tlv.js.map