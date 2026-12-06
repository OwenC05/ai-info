import { XMLParser } from 'fast-xml-parser';

export type XmlNode = Record<string, unknown>;

// Feeds that escape their HTML as entities (rather than CDATA) expand far past the parser's
// default 100k-character allowance. Inputs here are size-capped responses from a fixed
// source list, so the limits are raised rather than removed.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: {
    enabled: true,
    maxExpandedLength: 200_000_000,
    maxTotalExpansions: 20_000_000,
  },
});

export function parseXml(xml: string): XmlNode {
  return parser.parse(xml) as XmlNode;
}

export const isNode = (v: unknown): v is XmlNode => typeof v === 'object' && v !== null && !Array.isArray(v);

export function asArray(v: unknown): unknown[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Text of an element, whether the parser produced a string or an object with attributes. */
export function textOf(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return textOf(v[0]);
  if (isNode(v)) return textOf(v['#text']);
  return '';
}
