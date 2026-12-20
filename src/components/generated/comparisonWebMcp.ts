// WebMCP tools (https://developer.chrome.com/docs/ai/webmcp/imperative-api): lets browser agents
// read the comparison as data instead of scraping the table. Read-only. Does nothing when the page
// has no document.modelContext (every browser except Chrome with the WebMCP origin trial token).
import { DIMENSION_LABELS } from './comparisonData';
import { VENDORS, listAttributes, queryComparison } from './comparisonQuery';

interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Record<string, unknown>, context?: { signal?: AbortSignal }) => Promise<string> | string;
  annotations?: { readOnlyHint?: boolean };
}
interface ModelContext {
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => Promise<void> | void;
}

const json = (value: unknown) => JSON.stringify(value);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
const DIMENSION_IDS = DIMENSION_LABELS.map(d => d.id);

const TOOLS: WebMcpTool[] = [{
  name: 'list_comparison_vendors',
  description: 'Lists Convert and every competitor in the A/B testing tools comparison, with each vendor\'s plans and plan ids. Call it first to learn which vendors and plans the comparison covers.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: () => json({ vendors: VENDORS })
}, {
  name: 'list_comparison_attributes',
  description: 'Lists the attributes the comparison covers, grouped by dimension, with a definition where the table gives one. Use it to find the exact attribute names before comparing.',
  inputSchema: {
    type: 'object',
    properties: { dimension: { type: 'string', enum: DIMENSION_IDS, description: 'Limit the list to one dimension.' } }
  },
  annotations: { readOnlyHint: true },
  execute: input => json(listAttributes(typeof input.dimension === 'string' ? input.dimension : undefined))
}, {
  name: 'compare_vendors',
  description: 'Returns comparison rows with every plan\'s value for the chosen vendors, dimensions and attributes. Convert\'s plans are always included as the baseline. Cell notes explain a value when the table has one.',
  inputSchema: {
    type: 'object',
    properties: {
      vendors: { type: 'array', items: { type: 'string' }, description: 'Vendor ids or names. Leave out for all vendors.' },
      dimensions: { type: 'array', items: { type: 'string', enum: DIMENSION_IDS }, description: 'Leave out for all dimensions.' },
      attributes: { type: 'array', items: { type: 'string' }, description: 'Attribute names or parts of them, case-insensitive. Leave out for all attributes.' }
    }
  },
  annotations: { readOnlyHint: true },
  execute: input => json(queryComparison({ vendors: strings(input.vendors), dimensions: strings(input.dimensions), attributes: strings(input.attributes) }))
}];

export function registerComparisonTools(signal: AbortSignal, modelContext?: ModelContext) {
  const mc = modelContext ?? (document as Document & { modelContext?: ModelContext }).modelContext;
  if (!mc?.registerTool) return;
  // All tools or none: if one registration fails, unregister the others.
  const all = new AbortController();
  signal.addEventListener('abort', () => all.abort(), { once: true });
  Promise.all(TOOLS.map(tool => mc.registerTool(tool, { signal: all.signal }))).catch(err => {
    all.abort();
    console.warn('[comparison] WebMCP tools not registered:', err);
  });
}
