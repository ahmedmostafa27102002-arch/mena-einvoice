import { sha256Base64 } from '../core/crypto.js';

interface XmlAttr {
  rawName: string;
  prefix: string;
  localName: string;
  value: string;
}

interface XmlElementNode {
  kind: 'element';
  rawName: string;
  prefix: string;
  localName: string;
  attrs: XmlAttr[];
  children: XmlNode[];
}

interface XmlTextNode {
  kind: 'text';
  value: string;
}

type XmlNode = XmlElementNode | XmlTextNode;

function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          return String.fromCodePoint(parseInt(entity.slice(2), 16));
        }
        if (entity.startsWith('#')) {
          return String.fromCodePoint(parseInt(entity.slice(1), 10));
        }
        return `&${entity};`;
      }
    }
  });
}

function splitQName(rawName: string): { prefix: string; localName: string } {
  const idx = rawName.indexOf(':');
  if (idx === -1) return { prefix: '', localName: rawName };
  return { prefix: rawName.slice(0, idx), localName: rawName.slice(idx + 1) };
}

function parseAttributes(attrSource: string): XmlAttr[] {
  const attrs: XmlAttr[] = [];
  const regex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attrSource)) !== null) {
    const rawName = match[1] ?? '';
    const rawVal = match[2] ?? match[3] ?? '';
    const { prefix, localName } = splitQName(rawName);
    attrs.push({
      rawName,
      prefix,
      localName,
      value: decodeXmlEntities(rawVal.replace(/\r\n/g, '\n').replace(/[\r\n\t]/g, ' '))
    });
  }
  return attrs;
}

/**
 * Lightweight, zero-dependency XML parser producing an element/text AST suitable for W3C C14N 1.1.
 */
export function parseXmlDocument(xml: string): XmlElementNode {
  const normalized = xml.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let pos = 0;
  const len = normalized.length;
  const stack: XmlElementNode[] = [];
  let root: XmlElementNode | null = null;

  while (pos < len) {
    const lt = normalized.indexOf('<', pos);
    if (lt === -1) {
      const trailing = normalized.slice(pos);
      if (stack.length > 0 && trailing.length > 0) {
        stack[stack.length - 1]?.children.push({
          kind: 'text',
          value: decodeXmlEntities(trailing)
        });
      }
      break;
    }

    if (lt > pos && stack.length > 0) {
      const textChunk = normalized.slice(pos, lt);
      stack[stack.length - 1]?.children.push({
        kind: 'text',
        value: decodeXmlEntities(textChunk)
      });
    }

    if (normalized.startsWith('<!--', lt)) {
      const endComment = normalized.indexOf('-->', lt + 4);
      if (endComment === -1) throw new Error('Unclosed XML comment');
      pos = endComment + 3;
      continue;
    }

    if (normalized.startsWith('<?', lt)) {
      const endPi = normalized.indexOf('?>', lt + 2);
      if (endPi === -1) throw new Error('Unclosed XML processing instruction');
      pos = endPi + 2;
      continue;
    }

    if (normalized.startsWith('<![CDATA[', lt)) {
      const endCdata = normalized.indexOf(']]>', lt + 9);
      if (endCdata === -1) throw new Error('Unclosed CDATA section');
      const cdataText = normalized.slice(lt + 9, endCdata);
      if (stack.length > 0) {
        stack[stack.length - 1]?.children.push({ kind: 'text', value: cdataText });
      }
      pos = endCdata + 3;
      continue;
    }

    const gt = normalized.indexOf('>', lt + 1);
    if (gt === -1) throw new Error('Malformed XML: unclosed tag');

    const tagContent = normalized.slice(lt + 1, gt).trim();
    if (tagContent.startsWith('/')) {
      const closeName = tagContent.slice(1).trim();
      const top = stack.pop();
      if (!top || top.rawName !== closeName) {
        throw new Error(`Mismatched closing XML tag </${closeName}>`);
      }
      pos = gt + 1;
      continue;
    }

    const selfClosing = tagContent.endsWith('/');
    const cleanTag = selfClosing ? tagContent.slice(0, -1).trim() : tagContent;
    const spaceIdx = cleanTag.search(/\s/);
    const rawName = spaceIdx === -1 ? cleanTag : cleanTag.slice(0, spaceIdx);
    const attrStr = spaceIdx === -1 ? '' : cleanTag.slice(spaceIdx + 1);

    if (!rawName) throw new Error('Malformed XML: empty tag name');

    const { prefix, localName } = splitQName(rawName);
    const node: XmlElementNode = {
      kind: 'element',
      rawName,
      prefix,
      localName,
      attrs: parseAttributes(attrStr),
      children: []
    };

    if (stack.length > 0) {
      stack[stack.length - 1]?.children.push(node);
    } else {
      if (root) throw new Error('Malformed XML: multiple root elements');
      root = node;
    }

    if (!selfClosing) {
      stack.push(node);
    }
    pos = gt + 1;
  }

  if (stack.length !== 0) {
    throw new Error(`Malformed XML: unclosed element <${stack[stack.length - 1]?.rawName}>`);
  }
  if (!root) {
    throw new Error('Empty XML document: missing root element');
  }

  return root;
}

function getElementText(el: XmlElementNode): string {
  let out = '';
  for (const child of el.children) {
    if (child.kind === 'text') out += child.value;
    else out += getElementText(child);
  }
  return out;
}

function isQrDocumentReference(el: XmlElementNode): boolean {
  if (el.localName !== 'AdditionalDocumentReference') return false;
  for (const child of el.children) {
    if (child.kind === 'element' && child.localName === 'ID') {
      if (getElementText(child).trim().toUpperCase() === 'QR') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Strips ZATCA BT-31 excluded nodes (`UBLExtensions`, root `Signature`, `AdditionalDocumentReference[ID=QR]`)
 * and removes ignorable inter-element formatting whitespace inside container elements.
 */
function filterZatcaTree(node: XmlElementNode, isRoot: boolean): void {
  node.children = node.children.filter((child) => {
    if (child.kind !== 'element') return true;
    if (child.localName === 'UBLExtensions') return false;
    if (isRoot && child.localName === 'Signature') return false;
    if (isQrDocumentReference(child)) return false;
    return true;
  });

  const hasElementChildren = node.children.some((c) => c.kind === 'element');
  if (hasElementChildren) {
    node.children = node.children.filter(
      (c) => !(c.kind === 'text' && /^\s*$/.test(c.value))
    );
  }

  for (const child of node.children) {
    if (child.kind === 'element') {
      filterZatcaTree(child, false);
    }
  }
}

function escapeC14nText(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#xD;');
}

function escapeC14nAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#x9;')
    .replace(/\n/g, '&#xA;')
    .replace(/\r/g, '&#xD;');
}

function serializeC14n11(
  node: XmlElementNode,
  inScopeNs: ReadonlyMap<string, string>
): string {
  const nextScope = new Map(inScopeNs);
  const nsDecls: Array<{ prefix: string; uri: string }> = [];
  const regularAttrs: XmlAttr[] = [];

  for (const attr of node.attrs) {
    if (attr.rawName === 'xmlns') {
      nextScope.set('', attr.value);
      nsDecls.push({ prefix: '', uri: attr.value });
    } else if (attr.prefix === 'xmlns') {
      nextScope.set(attr.localName, attr.value);
      nsDecls.push({ prefix: attr.localName, uri: attr.value });
    } else {
      regularAttrs.push(attr);
    }
  }

  const emittedNs = nsDecls
    .filter(({ prefix, uri }) => {
      const prev = inScopeNs.get(prefix);
      if (prefix === '' && uri === '' && prev === undefined) return false;
      return prev !== uri;
    })
    .sort((a, b) => (a.prefix < b.prefix ? -1 : a.prefix > b.prefix ? 1 : 0));

  const sortedAttrs = regularAttrs.sort((a, b) => {
    const nsA = a.prefix ? (nextScope.get(a.prefix) ?? '') : '';
    const nsB = b.prefix ? (nextScope.get(b.prefix) ?? '') : '';
    if (nsA !== nsB) return nsA < nsB ? -1 : 1;
    return a.localName < b.localName ? -1 : a.localName > b.localName ? 1 : 0;
  });

  let out = `<${node.rawName}`;
  for (const ns of emittedNs) {
    const attrName = ns.prefix === '' ? 'xmlns' : `xmlns:${ns.prefix}`;
    out += ` ${attrName}="${escapeC14nAttr(ns.uri)}"`;
  }
  for (const attr of sortedAttrs) {
    out += ` ${attr.rawName}="${escapeC14nAttr(attr.value)}"`;
  }
  out += '>';

  for (const child of node.children) {
    if (child.kind === 'text') {
      out += escapeC14nText(child.value);
    } else {
      out += serializeC14n11(child, nextScope);
    }
  }

  out += `</${node.rawName}>`;
  return out;
}

/**
 * Canonicalizes a ZATCA UBL 2.1 XML invoice per BT-31 & W3C Canonical XML 1.1 (`http://www.w3.org/2006/12/xml-c14n11`)
 * and returns both the canonical UTF-8 XML string and its Base64-encoded SHA-256 digest.
 */
export function canonicalizeAndHashZatcaXml(xml: string): {
  canonicalXml: string;
  xmlHashBase64: string;
  algorithmUri: 'http://www.w3.org/2006/12/xml-c14n11';
} {
  if (!xml || !xml.trim()) {
    throw new Error('XML input cannot be empty');
  }
  const root = parseXmlDocument(xml);
  filterZatcaTree(root, true);
  const canonicalXml = serializeC14n11(root, new Map([['', '']]));
  const xmlHashBase64 = sha256Base64(canonicalXml);
  return {
    canonicalXml,
    xmlHashBase64,
    algorithmUri: 'http://www.w3.org/2006/12/xml-c14n11'
  };
}
