// Read-only views of the comparison data for the WebMCP tools (comparisonWebMcp.ts).
// No public JSON copy: the table sits behind the email form on convert.com, and a public
// file would give the data away without it (Dec 2026). No DOM, no React.
import { COMPARISON_DATA, COMPETITORS, CONVERT_PLANS, DIMENSION_LABELS, parseValueTooltip, type ComparisonDimension } from './comparisonData';

// Bump with every sheet sync so agents can tell which snapshot they read.
export const DATASET_VERSION = '2026-12';
export const PAGE_URL = 'https://www.convert.com/a-b-testing-tools-comparison/comparison-guide/';

export interface Cell {
  value: string | boolean;
  note?: string;
}
export interface Vendor {
  id: string;
  name: string;
  formerly?: string;
  isConvert: boolean;
  plans: { id: string; name: string | null }[];
}
export interface Row {
  attribute: string;
  dimension: ComparisonDimension;
  definition?: string;
  values: Record<string, Cell>;
}

export const VENDORS: Vendor[] = [
  { id: 'convert', name: 'Convert', isConvert: true, plans: CONVERT_PLANS.map(p => ({ id: p.id, name: p.name })) },
  ...COMPETITORS.map(c => ({
    id: c.id,
    name: c.name,
    ...(c.formerly ? { formerly: c.formerly } : {}),
    isConvert: false,
    plans: c.plans.map(p => ({ id: p.id, name: p.name || null }))
  }))
];

const toCell = (raw: ComparisonDataPointValue | undefined): Cell => {
  const parsed = parseValueTooltip(raw ?? 'Unknown');
  return parsed.tooltip ? { value: parsed.primaryValue, note: parsed.tooltip } : { value: parsed.primaryValue };
};
type ComparisonDataPointValue = (typeof COMPARISON_DATA)[number]['values'][string];

const toRow = (d: (typeof COMPARISON_DATA)[number], planIds: string[]): Row => ({
  attribute: d.attribute,
  dimension: d.dimension,
  ...(d.tooltip ? { definition: d.tooltip } : {}),
  values: Object.fromEntries(planIds.map(id => [id, toCell(d.values[id])]))
});

const norm = (s: string) => s.trim().toLowerCase();

export function listAttributes(dimension?: string) {
  const dims = dimension ? DIMENSION_LABELS.filter(d => d.id === norm(dimension)) : DIMENSION_LABELS;
  if (dimension && dims.length === 0) return { error: `Unknown dimension "${dimension}". Use one of: ${DIMENSION_LABELS.map(d => d.id).join(', ')}.` };
  return {
    dimensions: dims.map(d => ({
      id: d.id,
      label: d.label,
      attributes: COMPARISON_DATA.filter(r => r.dimension === d.id).map(r => (r.tooltip ? { name: r.attribute, definition: r.tooltip } : { name: r.attribute }))
    }))
  };
}

export interface QueryInput {
  vendors?: string[];
  dimensions?: string[];
  attributes?: string[];
}

// Convert is always included: the table is a comparison against Convert's plans.
export function queryComparison(input: QueryInput = {}) {
  const notFound: string[] = [];
  const pick = <T,>(wanted: string[] | undefined, all: T[], matches: (item: T, w: string) => boolean, label: string) => {
    if (!wanted?.length) return all;
    const hits = all.filter(item => wanted.some(w => matches(item, norm(w))));
    wanted.filter(w => !all.some(item => matches(item, norm(w)))).forEach(w => notFound.push(`${label} "${w}"`));
    return hits;
  };
  const vendors = pick(input.vendors, VENDORS, (v, w) => norm(v.id) === w || norm(v.name) === w || (v.formerly ? norm(v.formerly) === w : false), 'vendor');
  if (!vendors.some(v => v.isConvert)) vendors.unshift(VENDORS[0]);
  const dims = pick(input.dimensions, DIMENSION_LABELS, (d, w) => d.id === w || norm(d.label) === w, 'dimension').map(d => d.id);
  const rows = pick(
    input.attributes,
    COMPARISON_DATA.filter(r => dims.includes(r.dimension)),
    (r, w) => norm(r.attribute).includes(w),
    'attribute'
  );
  const planIds = vendors.flatMap(v => v.plans.map(p => p.id));
  return {
    version: DATASET_VERSION,
    source: PAGE_URL,
    vendors,
    rows: rows.map(r => toRow(r, planIds)),
    ...(notFound.length ? { notFound } : {})
  };
}
