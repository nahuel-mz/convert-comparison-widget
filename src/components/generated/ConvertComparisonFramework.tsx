import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Info, X, CurrencyDollar, Headphones, Database, ShieldCheck, Lightning, CaretLeft, CaretDown, SlidersHorizontal, ArrowLeft, MagnifyingGlass, PushPin } from '@phosphor-icons/react';
import { pdf, PDFViewer } from '@react-pdf/renderer';
import { cn } from '../../lib/utils';
import { useIsMobile } from '../../hooks/use-mobile';
import { ComparisonPdfDocument, type ComparisonPdfDocumentProps } from './ComparisonPdfDocument';

import { DIMENSION_LABELS, COMPETITORS, CONVERT_PLANS, COMPARISON_DATA, parseValueTooltip, type ComparisonDimension, type PlanData, type Competitor, type ComparisonDataPoint, type ParsedValue } from './comparisonData';
import { registerComparisonTools } from './comparisonWebMcp';

// --- Constants ---
const SELECTED_OPTION_CLASSES = 'border-primary bg-accent text-foreground shadow-md';
// Desktop table column widths (px). The three Convert columns are sticky, so every px added
// here comes out of the space left for competitor columns — keep the sticky block (attr + 3 plans)
// near its old 620px. Row labels wrap rather than widen the column.
const ATTR_COL_W = 224;
const PLAN_COL_W = 144;
// .pt-cmp values (convert-lps kameleoon-alternative / features-api / jtbd-template), verbatim.
const CMP_HAIRLINE = '1px solid var(--color-ink-200)';
const CMP_GROUP_LINE = '1px solid var(--color-ink-300)'; // vendor boundaries + the end of the Convert block
const CMP_HEAD_LABEL: React.CSSProperties = { fontSize: '12px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' };
const PIN_EDGE_SHADOW = '2px 0 4px rgba(15,23,42,0.06)';
// Icons stay here (React); labels come from comparisonData.
const DIMENSION_ICONS: Record<ComparisonDimension, React.ReactNode> = {
  pricing: <CurrencyDollar className="w-4 h-4" />,
  scale: <Database className="w-4 h-4" />,
  features: <Lightning className="w-4 h-4" />,
  governance: <ShieldCheck className="w-4 h-4" />,
  support: <Headphones className="w-4 h-4" />
};
const DIMENSIONS = DIMENSION_LABELS.map(d => ({ ...d, icon: DIMENSION_ICONS[d.id] }));
const CompetitorName = ({
  comp,
  noteSize
}: {
  comp: Competitor;
  noteSize: string;
}) => <>
    {comp.name}
    {comp.formerly && <span style={{
    display: 'block',
    fontSize: noteSize,
    fontWeight: 400,
    color: 'var(--color-ink-600)',
    letterSpacing: 0,
    textTransform: 'none'
  }}>(formerly {comp.formerly})</span>}
  </>;

// --- Helpers ---
const SEPARATE_PRODUCT_BADGE_STYLE: React.CSSProperties = {
  background: 'var(--color-orange-50)',
  color: 'var(--color-orange-700)',
  border: '1px solid var(--color-orange-200)',
  fontSize: '12px',
  padding: '2px 8px',
  borderRadius: '99px',
  fontWeight: 500,
  whiteSpace: 'nowrap',
  fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
};

// Standalone tooltip
const InlineTooltip = ({
  content
}: {
  content: string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const tooltipId = React.useId();
  const open = () => {
    const el = triggerRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      // Anchor to the trigger in viewport space so the tooltip can escape the
      // table's overflow-auto scroll container (which would otherwise clip it).
      setCoords({ left: r.left + r.width / 2, top: r.top });
    }
    setIsOpen(true);
  };
  const close = () => setIsOpen(false);
  return <span className="relative inline-block" onMouseEnter={open} onMouseLeave={close}>
      <button ref={triggerRef} type="button" aria-label="Show more information" aria-describedby={isOpen ? tooltipId : undefined} aria-expanded={isOpen} onFocus={open} onBlur={close} onClick={() => isOpen ? close() : open()} className="inline-flex items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none">
        <Info className="w-3 h-3 cursor-help" />
      </button>
      {isOpen && coords && createPortal(<div id={tooltipId} role="tooltip" style={{
      position: 'fixed',
      left: coords.left,
      top: coords.top - 8,
      transform: 'translate(-50%, -100%)',
      zIndex: 1000
    }} className="w-64 rounded-lg bg-ink-900 px-3 py-2 text-[13px] leading-snug text-white shadow-xl pointer-events-none">
        <span>{content}</span>
      </div>, document.body)}
    </span>;
};
// Value key (table footer). The terms are the sheet's own values; what each one means needs copy
// from Victoria / Trina. Only terms that occur in the data are listed.
const VALUE_KEY = [
  { term: 'Unknown', meaning: '[COPY NEEDED: what "Unknown" means]' },
  { term: 'Not specified', meaning: '[COPY NEEDED: what "Not specified" means]' },
  { term: 'Not publicly listed', meaning: '[COPY NEEDED: what "Not publicly listed" means]' },
  { term: 'Not publicly stated', meaning: '[COPY NEEDED: what "Not publicly stated" means]' },
  { term: 'Not disclosed', meaning: '[COPY NEEDED: what "Not disclosed" means]' },
  { term: 'Not available', meaning: '[COPY NEEDED: what "Not available" means]' }
].filter(k => COMPARISON_DATA.some(d => Object.values(d.values).some(v => parseValueTooltip(v).primaryValue === k.term)));
const ValueCell = ({
  value,
  isConvertCol = false
}: {
  value: string | boolean | 'Unknown' | 'Gated' | 'Not disclosed' | 'Not available';
  isConvertCol?: boolean;
}) => {
  const parsedValue = parseValueTooltip(value);
  if (typeof parsedValue.primaryValue === 'boolean') {
    if (parsedValue.primaryValue) {
      return <div className="inline-flex items-center justify-center gap-1">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2.5 7L5.5 10L11.5 4" stroke={isConvertCol ? 'var(--color-blue-700)' : 'var(--color-blue-600)'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
        </div>;
    }
    return <div className="inline-flex items-center justify-center">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M2 2L10 10M10 2L2 10" stroke="var(--color-ink-400)" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </div>;
  }
  const visibleValue = parsedValue.primaryValue;
  if (visibleValue === 'Gated') {
    return <div className="inline-flex items-center gap-1.5">
        <span className="inline-block px-2 py-0.5 text-[12px] font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded">{visibleValue}</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  if (visibleValue === 'Unknown') {
    return <div className="inline-flex items-center gap-1.5">
        <span className="text-[14px] italic text-ink-600">{visibleValue}</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  const isSeparateProduct = typeof visibleValue === 'string' && visibleValue.toLowerCase().includes('separate product');
  if (isSeparateProduct) {
    return <div className="inline-flex items-center gap-1.5">
        <span style={SEPARATE_PRODUCT_BADGE_STYLE}>Separate product</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  const isNeutral = ['Not disclosed', 'Not available', 'Not specified', 'Not publicly listed', 'Not publicly stated'].includes(visibleValue as string);
  return <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={cn('text-[14px] leading-snug', isNeutral ? 'text-ink-600 italic' : 'text-foreground')}>{visibleValue}</span>
      {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
    </div>;
};
const MobileValue = ({
  value
}: {
  value: string | boolean | 'Unknown' | 'Gated' | 'Not disclosed' | 'Not available';
}) => {
  const parsedValue = parseValueTooltip(value);
  if (typeof parsedValue.primaryValue === 'boolean') {
    return parsedValue.primaryValue ? <div className="inline-flex items-center gap-1">
          <div className="inline-flex items-center justify-center w-5 h-5">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M2.5 7L5.5 10L11.5 4" stroke="var(--color-blue-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
        </div> : <div className="inline-flex items-center gap-1">
          <div className="inline-flex items-center justify-center w-5 h-5">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M2 2L10 10M10 2L2 10" stroke="var(--color-ink-400)" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </div>
          {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
        </div>;
  }
  const visibleValue = parsedValue.primaryValue;
  if (visibleValue === 'Gated') {
    return <div className="inline-flex items-center gap-1.5">
        <span className="inline-block px-2 py-0.5 text-[12px] font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded">{visibleValue}</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  if (visibleValue === 'Unknown') {
    return <div className="inline-flex items-center gap-1.5">
        <span className="text-[13px] italic text-ink-600">{visibleValue}</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  const isSeparateProduct = typeof visibleValue === 'string' && visibleValue.toLowerCase().includes('separate product');
  if (isSeparateProduct) {
    return <div className="inline-flex items-center gap-1.5">
        <span style={SEPARATE_PRODUCT_BADGE_STYLE}>Separate product</span>
        {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
      </div>;
  }
  const isNeutral = ['Not disclosed', 'Not available', 'Not specified', 'Not publicly listed', 'Not publicly stated'].includes(visibleValue as string);
  return <div className="inline-flex items-start gap-1 flex-wrap">
      <span className={cn('text-[13px] leading-snug text-left', isNeutral ? 'text-ink-600 italic' : 'text-foreground')}>{visibleValue}</span>
      {parsedValue.tooltip && <InlineTooltip content={parsedValue.tooltip} />}
    </div>;
};

// --- Mobile Filter Drawer ---
interface MobileFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDimensions: ComparisonDimension[];
  selectedCompetitors: string[];
  toggleDimension: (d: ComparisonDimension) => void;
  toggleCompetitor: (id: string) => void;
  selectAllDimensions: () => void;
  deselectAllDimensions: () => void;
  selectAllCompetitors: () => void;
  deselectAllCompetitors: () => void;
}
const MobileFilterDrawer = ({
  isOpen,
  onClose,
  selectedDimensions,
  selectedCompetitors,
  toggleDimension,
  toggleCompetitor,
  selectAllDimensions,
  deselectAllDimensions,
  selectAllCompetitors,
  deselectAllCompetitors
}: MobileFilterDrawerProps) => <AnimatePresence>
    {isOpen && <div className="fixed inset-0 z-[300] flex flex-col justify-end">
        <motion.div initial={{
      opacity: 0
    }} animate={{
      opacity: 1
    }} exit={{
      opacity: 0
    }} className="absolute inset-0 bg-black/40" onClick={onClose} />
        <motion.div initial={{
      y: '100%'
    }} animate={{
      y: 0
    }} exit={{
      y: '100%'
    }} transition={{
      type: 'spring',
      damping: 30,
      stiffness: 300
    }} className="relative bg-card rounded-t-2xl shadow-2xl max-h-[80vh] flex flex-col">
          <div className="flex justify-center pt-3 pb-1"><div className="w-10 h-1 rounded-full bg-border" /></div>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 className="text-[13px] font-semibold text-foreground uppercase tracking-[0.1em]">Filters</h2>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted border border-border text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
          </div>
          <div className="overflow-y-auto flex-1 p-4 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[12px] font-semibold text-foreground uppercase tracking-[0.1em] border-l-2 border-primary pl-2">Alternatives</h3>
                <div className="flex gap-2">
                  <button onClick={selectAllCompetitors} className="text-[13px] text-blue-600 hover:underline font-medium">All</button>
                  <span className="text-ink-400 text-[13px]">|</span>
                  <button onClick={deselectAllCompetitors} className="text-[13px] text-blue-600 hover:underline font-medium">None</button>
                </div>
              </div>
              <div className="space-y-2">
                {COMPETITORS.map(comp => <button key={comp.id} onClick={() => toggleCompetitor(comp.id)} className={cn('w-full flex items-center justify-between p-3 rounded-lg text-left transition-all text-sm border-2', selectedCompetitors.includes(comp.id) ? SELECTED_OPTION_CLASSES : 'bg-card text-foreground hover:bg-accent border-border')}>
                    <span className="font-semibold"><CompetitorName comp={comp} noteSize="12px" /></span>
                    {selectedCompetitors.includes(comp.id) && <Check className="w-4 h-4 text-primary" />}
                  </button>)}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[12px] font-semibold text-foreground uppercase tracking-[0.1em] border-l-2 border-primary pl-2">Dimensions</h3>
                <div className="flex gap-2">
                  <button onClick={selectAllDimensions} className="text-[13px] text-blue-600 hover:underline font-medium">All</button>
                  <span className="text-ink-400 text-[13px]">|</span>
                  <button onClick={deselectAllDimensions} className="text-[13px] text-blue-600 hover:underline font-medium">None</button>
                </div>
              </div>
              <div className="space-y-2">
                {DIMENSIONS.map(dim => <button key={dim.id} onClick={() => toggleDimension(dim.id)} className={cn('w-full flex items-center gap-3 p-3 rounded-lg text-left transition-all text-sm border-2', selectedDimensions.includes(dim.id) ? SELECTED_OPTION_CLASSES : 'bg-card text-foreground hover:bg-accent border-border')}>
                    <div className="flex-shrink-0 text-primary">{dim.icon}</div>
                    <span className="font-semibold truncate">{dim.label}</span>
                  </button>)}
              </div>
            </div>
          </div>
          <div className="p-4 border-t border-border">
            <button onClick={onClose} className="btn-primary w-full">Apply Filters</button>
          </div>
        </motion.div>
      </div>}
  </AnimatePresence>;

// --- Mobile Competitor Picker ---
interface MobileCompetitorPickerProps {
  isOpen: boolean;
  onClose: () => void;
  availableCompetitors: Competitor[];
  activeCompetitorId: string;
  onSelect: (id: string) => void;
}
const MobileCompetitorPicker = ({
  isOpen,
  onClose,
  availableCompetitors,
  activeCompetitorId,
  onSelect
}: MobileCompetitorPickerProps) => {
  const [query, setQuery] = useState('');
  const filtered = availableCompetitors.filter(c => `${c.name} ${c.formerly ?? ''}`.toLowerCase().includes(query.toLowerCase()));
  return <AnimatePresence>
      {isOpen && <div className="fixed inset-0 z-[400] flex flex-col justify-end">
          <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="absolute inset-0 bg-black/40" onClick={onClose} />
          <motion.div initial={{
        y: '100%'
      }} animate={{
        y: 0
      }} exit={{
        y: '100%'
      }} transition={{
        type: 'spring',
        damping: 30,
        stiffness: 300
      }} className="relative bg-card rounded-t-2xl shadow-2xl flex flex-col" style={{
        maxHeight: '70vh'
      }}>
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0"><div className="w-10 h-1 rounded-full bg-border" /></div>
            <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
              <h2 className="text-[13px] font-semibold text-foreground uppercase tracking-[0.1em]">Choose Competitor</h2>
              <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted border border-border text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
            {availableCompetitors.length > 4 && <div className="px-4 pt-3 pb-2 flex-shrink-0">
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg border-2 border-border bg-muted">
                  <MagnifyingGlass className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                  <input type="text" placeholder="Search competitors…" value={query} onChange={e => setQuery(e.target.value)} className="flex-1 bg-transparent text-[15px] text-foreground placeholder:text-ink-600 outline-none" />
                  {query && <button onClick={() => setQuery('')} className="text-muted-foreground hover:text-foreground"><X className="w-3 h-3" /></button>}
                </div>
              </div>}
            <div className="overflow-y-auto flex-1 px-4 pb-4 pt-1 space-y-2">
              {filtered.length === 0 && <div className="py-8 text-center text-[14px] text-muted-foreground">No competitors match your search</div>}
              {filtered.map(comp => <button key={comp.id} onClick={() => {
            onSelect(comp.id);
            onClose();
          }} className={cn('w-full flex items-center justify-between p-3 rounded-lg text-left transition-all text-sm border-2', activeCompetitorId === comp.id ? SELECTED_OPTION_CLASSES : 'bg-card text-foreground hover:bg-accent border-border')}>
                  <div>
                    <span className="font-semibold">{comp.name}</span>
                    <span className="text-[12px] text-ink-600 ml-2">{comp.plans.length} plan{comp.plans.length !== 1 ? 's' : ''}</span>
                    {comp.formerly && <span className="block text-[12px] text-ink-600">(formerly {comp.formerly})</span>}
                  </div>
                  {activeCompetitorId === comp.id && <Check className="w-4 h-4 text-primary flex-shrink-0" />}
                </button>)}
            </div>
          </motion.div>
        </div>}
    </AnimatePresence>;
};

// --- Mobile Stacked Comparison View ---
interface MobileComparisonViewProps {
  filteredAttributes: ComparisonDataPoint[];
  selectedCompetitors: string[];
  onBack: () => void;
  onOpenFilters: () => void;
  selectedDimensions: ComparisonDimension[];
}
const MobileComparisonView = ({
  filteredAttributes,
  selectedCompetitors,
  onBack,
  onOpenFilters,
  selectedDimensions
}: MobileComparisonViewProps) => {
  const availableCompetitors = COMPETITORS.filter(c => selectedCompetitors.includes(c.id));
  const [activeCompetitorId, setActiveCompetitorId] = useState<string>(availableCompetitors[0]?.id ?? '');
  const [convertPlanIdx, setConvertPlanIdx] = useState(0);
  const [competitorPlanIdx, setCompetitorPlanIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [convertDropdownOpen, setConvertDropdownOpen] = useState(false);
  const [compDropdownOpen, setCompDropdownOpen] = useState(false);
  useEffect(() => {
    if (!selectedCompetitors.includes(activeCompetitorId) && availableCompetitors.length > 0) {
      setActiveCompetitorId(availableCompetitors[0].id);
      setCompetitorPlanIdx(0);
    }
  }, [selectedCompetitors, activeCompetitorId, availableCompetitors]);
  useEffect(() => {
    setCompetitorPlanIdx(0);
  }, [activeCompetitorId]);
  const activeCompetitor = COMPETITORS.find(c => c.id === activeCompetitorId);
  const activeConvertPlan = CONVERT_PLANS[convertPlanIdx];
  const activeCompetitorPlan = activeCompetitor?.plans[competitorPlanIdx];
  const groupedAttributes = useMemo(() => {
    const groups: Record<string, ComparisonDataPoint[]> = {};
    filteredAttributes.forEach(attr => {
      if (!groups[attr.dimension]) groups[attr.dimension] = [];
      groups[attr.dimension].push(attr);
    });
    return groups;
  }, [filteredAttributes]);
  if (availableCompetitors.length === 0) {
    return <div className="flex flex-col h-full">
        <div className="p-4 border-b border-border bg-card flex items-center gap-3">
          <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" /></button>
          <span className="text-sm font-semibold text-foreground">Comparison</span>
        </div>
        <div className="flex-1 flex items-center justify-center p-8 text-center">
          <div>
            <p className="text-sm font-semibold text-foreground mb-1">No competitors selected</p>
            <p className="text-xs text-muted-foreground mb-4">Open filters to choose alternatives to compare.</p>
            <button onClick={onOpenFilters} className="btn-primary btn-sm mx-auto">
              <SlidersHorizontal className="w-4 h-4" />
              <span>Open Filters</span>
            </button>
          </div>
        </div>
      </div>;
  }
  return <div className="flex flex-col h-full">
      <MobileCompetitorPicker isOpen={pickerOpen} onClose={() => setPickerOpen(false)} availableCompetitors={availableCompetitors} activeCompetitorId={activeCompetitorId} onSelect={id => setActiveCompetitorId(id)} />
      {/* ── Sticky column headers ── */}
      <div className="flex-shrink-0 flex bg-card" style={{ borderBottom: '2px solid var(--color-ink-300)', position: 'relative', zIndex: 10 }}>
        {/* Attribute col: back + filters */}
        <div style={{ width: '38%' }} className="px-2.5 py-2.5 border-r border-border flex items-center justify-between">
          <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button onClick={onOpenFilters} className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-border bg-white text-ink-700 text-[12px] font-semibold uppercase tracking-wide hover:border-primary hover:text-primary transition-colors">
            <SlidersHorizontal className="w-3 h-3" />
            <span>Filters</span>
          </button>
        </div>

        {/* Convert col */}
        <div style={{ width: '31%', position: 'relative' }} className="px-2 py-2 border-r border-border bg-blue-50/80 flex flex-col gap-1.5">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-blue-700">Convert</span>
          <button
            onClick={() => { setConvertDropdownOpen(o => !o); setCompDropdownOpen(false); }}
            className="w-full flex items-center justify-between px-1.5 py-1.5 rounded border border-blue-200 bg-white text-left"
          >
            <span className="text-[13px] font-semibold text-blue-700 truncate">{CONVERT_PLANS[convertPlanIdx].name}</span>
            <CaretDown className="w-3 h-3 text-blue-600 flex-shrink-0" />
          </button>
          {convertDropdownOpen && (
            <div className="absolute left-0 right-0 bg-white rounded-lg shadow-xl border border-border overflow-hidden" style={{ top: '100%', zIndex: 50 }}>
              {CONVERT_PLANS.map((plan, idx) => (
                <button
                  key={plan.id}
                  onClick={() => { setConvertPlanIdx(idx); setConvertDropdownOpen(false); }}
                  className={cn('w-full text-left px-3 py-2 text-xs border-b border-border last:border-0 transition-colors', convertPlanIdx === idx ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-foreground hover:bg-muted')}
                >
                  {plan.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Competitor col */}
        <div style={{ width: '31%', position: 'relative' }} className="px-2 py-2 flex flex-col gap-1.5">
          <button
            onClick={() => { setPickerOpen(true); setConvertDropdownOpen(false); setCompDropdownOpen(false); }}
            className="flex items-center gap-0.5 text-left min-w-0"
          >
            <span className="text-[12px] font-semibold uppercase tracking-wider text-foreground truncate">{activeCompetitor ? <CompetitorName comp={activeCompetitor} noteSize="11px" /> : '—'}</span>
            {availableCompetitors.length > 1 && <CaretDown className="w-2.5 h-2.5 text-muted-foreground flex-shrink-0" />}
          </button>
          {activeCompetitor && activeCompetitor.plans.length > 1 ? (
            <>
              <button
                onClick={() => { setCompDropdownOpen(o => !o); setConvertDropdownOpen(false); }}
                className="w-full flex items-center justify-between px-1.5 py-1.5 rounded border border-border bg-white text-left"
              >
                <span className="text-[13px] font-semibold text-foreground truncate">{activeCompetitor.plans[competitorPlanIdx].name}</span>
                <CaretDown className="w-3 h-3 text-muted-foreground flex-shrink-0" />
              </button>
              {compDropdownOpen && (
                <div className="absolute left-0 right-0 bg-white rounded-lg shadow-xl border border-border overflow-hidden" style={{ top: '100%', zIndex: 50 }}>
                  {activeCompetitor.plans.map((plan, idx) => (
                    <button
                      key={plan.id}
                      onClick={() => { setCompetitorPlanIdx(idx); setCompDropdownOpen(false); }}
                      className={cn('w-full text-left px-3 py-2 text-xs border-b border-border last:border-0 transition-colors', competitorPlanIdx === idx ? 'bg-muted text-foreground font-semibold' : 'text-foreground hover:bg-muted')}
                    >
                      {plan.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : activeCompetitor?.plans.length === 1 && activeCompetitor.plans[0].name ? (
            <div className="px-1.5 py-1.5 rounded border border-border bg-muted text-[13px] font-semibold text-muted-foreground text-center">
              {activeCompetitor.plans[0].name}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {Object.entries(groupedAttributes).map(([dimension, attrs]) => {
        const dimMeta = DIMENSIONS.find(d => d.id === dimension);
        return <div key={dimension}>
              <div className="flex items-center gap-2 px-3 py-2 bg-secondary border-b border-border">
                <div className="text-primary flex-shrink-0">{dimMeta?.icon}</div>
                <span className="text-[12px] font-semibold uppercase tracking-[0.1em] text-foreground">{dimMeta?.label}</span>
              </div>
              <div className="w-full" style={{
            display: 'table',
            tableLayout: 'fixed'
          }}>
                {attrs.map((attr, idx) => <div key={attr.attribute} style={{
              display: 'table-row'
            }} className={cn(idx % 2 === 1 ? 'bg-muted/40' : 'bg-card')}>
                    <div style={{
                display: 'table-cell',
                width: '38%',
                verticalAlign: 'middle'
              }} className="px-2 py-2.5 border-b border-border">
                      <div className="flex items-start gap-1">
                        <span className="text-[13px] font-medium leading-snug break-words min-w-0">{attr.attribute}</span>
                        {attr.tooltip && <div className="mt-0.5 flex-shrink-0"><InlineTooltip content={attr.tooltip} /></div>}
                      </div>
                    </div>
                    <div style={{
                display: 'table-cell',
                verticalAlign: 'middle'
              }} className="px-2 py-2.5 text-center border-b border-l border-border bg-blue-50/60">
                      <MobileValue value={attr.values[activeConvertPlan.id] ?? 'Not disclosed'} />
                    </div>
                    <div style={{
                display: 'table-cell',
                verticalAlign: 'middle'
              }} className="px-2 py-2.5 text-center border-b border-l border-border">
                      <MobileValue value={activeCompetitorPlan ? attr.values[activeCompetitorPlan.id] ?? 'Unknown' : 'Unknown'} />
                    </div>
                  </div>)}
              </div>
            </div>;
      })}
        {filteredAttributes.length === 0 && <div className="flex flex-col items-center justify-center p-12 text-center">
            <p className="text-sm font-semibold text-foreground mb-1">No attributes to show</p>
            <p className="text-xs text-muted-foreground">Select at least one dimension in filters.</p>
          </div>}
      </div>
      <div className="px-3 py-2 flex items-center justify-center flex-shrink-0" style={{ borderTop: '1px solid var(--color-ink-300)', backgroundColor: '#ffffff' }}>
        <span style={{ fontSize: '12px', color: 'var(--color-ink-600)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>© {new Date().getFullYear()} Convert</span>
      </div>
    </div>;
};

const svgToPng = (url: string, width: number, height: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width * 2
      canvas.height = height * 2
      const ctx = canvas.getContext('2d')!
      ctx.scale(2, 2)
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error(`Failed to load SVG: ${url}`))
    img.src = url
  })

const buildComparingText = (selectedCompetitorIds: string[]): string => {
  const convertPart = `Convert (${CONVERT_PLANS.map(p => p.name).join(', ')})`
  const competitorParts = COMPETITORS
    .filter(c => selectedCompetitorIds.includes(c.id))
    .map(c => {
      const planNames = c.plans.map(p => p.name).filter(Boolean)
      const name = c.formerly ? `${c.name}, formerly ${c.formerly}` : c.name
      return planNames.length ? `${name} (${planNames.join(', ')})` : name
    })
    .join(' | ')
  return competitorParts ? `${convertPart} vs. ${competitorParts}` : convertPart
}

// --- Main Component ---
export const ConvertComparisonFramework = () => {
  const isMobile = useIsMobile();
  const [showTable, setShowTable] = useState<boolean>(false);
  const [selectedDimensions, setSelectedDimensions] = useState<ComparisonDimension[]>([]);
  const [selectedCompetitors, setSelectedCompetitors] = useState<string[]>([]);
  // The filter sidebar takes 280px. Below 1200px it starts closed so competitor columns get the room.
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => typeof window === 'undefined' || window.innerWidth >= 1200);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  // WebMCP: read-only tools that let browser agents query the comparison (no-op without the API).
  useEffect(() => {
    const controller = new AbortController();
    registerComparisonTools(controller.signal);
    return () => controller.abort();
  }, []);
  const toggleDimension = (dim: ComparisonDimension) => setSelectedDimensions(prev => prev.includes(dim) ? prev.filter(d => d !== dim) : [...prev, dim]);
  const toggleCompetitor = (id: string) => setSelectedCompetitors(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);
  const selectAllDimensions = () => setSelectedDimensions(DIMENSIONS.map(d => d.id));
  const deselectAllDimensions = () => setSelectedDimensions([]);
  const selectAllCompetitors = () => setSelectedCompetitors(COMPETITORS.map(c => c.id));
  const deselectAllCompetitors = () => setSelectedCompetitors([]);
  const [isExporting, setIsExporting] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<ComparisonPdfDocumentProps | null>(null);
  const filteredAttributes = useMemo(() => COMPARISON_DATA.filter(d => selectedDimensions.includes(d.dimension)), [selectedDimensions]);
  const totalCompetitorColumns = selectedCompetitors.reduce((acc, compId) => {
    const comp = COMPETITORS.find(c => c.id === compId);
    return acc + (comp?.plans.length || 0);
  }, 0);
  // Dimension tabs (null = first selected dimension).
  const [activeTabRaw, setActiveTab] = useState<ComparisonDimension | 'all' | null>(null);
  const tabDims = DIMENSIONS.filter(d => selectedDimensions.includes(d.id));
  const activeTab: ComparisonDimension | 'all' = activeTabRaw === 'all' || (activeTabRaw && selectedDimensions.includes(activeTabRaw)) ? activeTabRaw : (tabDims[0]?.id ?? 'all');
  const tableRows = useMemo(() => filteredAttributes.filter(attr => activeTab === 'all' || attr.dimension === activeTab), [filteredAttributes, activeTab]);
  // Desktop table viewport: its width decides whether the Convert columns can stay pinned, and its
  // scroll position drives the edge fades that show there is more table to the right / below.
  const tableScrollRef = React.useRef<HTMLDivElement | null>(null);
  const tableResizeObs = React.useRef<ResizeObserver | null>(null);
  const [tableViewportW, setTableViewportW] = useState(0);
  const [scrollCues, setScrollCues] = useState({ right: false, bottom: false, barX: 0, barY: 0 });
  const updateScrollCues = React.useCallback(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    setTableViewportW(el.clientWidth);
    const right = el.scrollWidth - el.scrollLeft - el.clientWidth > 4;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
    const barX = el.offsetHeight - el.clientHeight;
    const barY = el.offsetWidth - el.clientWidth;
    setScrollCues(prev => prev.right === right && prev.bottom === bottom && prev.barX === barX && prev.barY === barY ? prev : { right, bottom, barX, barY });
  }, []);
  // Callback ref: the table mounts only after the setup screen's exit animation, so an effect keyed
  // on showTable runs too early and never sees it. Measure as soon as the element attaches.
  const setTableScrollEl = React.useCallback((el: HTMLDivElement | null) => {
    tableResizeObs.current?.disconnect();
    tableScrollRef.current = el;
    if (!el) return;
    tableResizeObs.current = new ResizeObserver(updateScrollCues);
    tableResizeObs.current.observe(el);
    updateScrollCues();
  }, [updateScrollCues]);
  // Content changes (rows, columns) change the scroll extent without resizing the viewport.
  useEffect(() => {
    updateScrollCues();
  }, [totalCompetitorColumns, tableRows.length, updateScrollCues]);
  // Convert plan pins. Automatic until the reader clicks a pin: all 3 pinned while two competitor
  // columns still fit beside them, none below that (the pinned block used to cover the whole
  // viewport and competitors scrolled underneath it, out of sight). Pins never exceed the room
  // left after one competitor column, so a competitor is always visible.
  const [pinnedOverride, setPinnedOverride] = useState<string[] | null>(null);
  const maxPins = Math.min(3, Math.max(0, Math.floor((tableViewportW - ATTR_COL_W - PLAN_COL_W) / PLAN_COL_W)));
  const autoPinned = tableViewportW >= ATTR_COL_W + 5 * PLAN_COL_W ? CONVERT_PLANS.map(p => p.id) : [];
  const pinnedConvert = CONVERT_PLANS.map(p => p.id).filter(id => (pinnedOverride ?? autoPinned).includes(id)).slice(0, maxPins);
  const togglePin = (id: string) => setPinnedOverride(pinnedConvert.includes(id) ? pinnedConvert.filter(p => p !== id) : [...pinnedConvert, id]);
  const pinLeft = (id: string) => `${ATTR_COL_W + pinnedConvert.indexOf(id) * PLAN_COL_W}px`;
  const lastPinned = pinnedConvert[pinnedConvert.length - 1];
  const buildPdfData = async () => {
    const logoPng = await svgToPng('/logo.svg', 220, 48)
    const today = new Date().toISOString().split('T')[0]

    const competitorGroups = [
      { name: 'Convert', formerly: undefined as string | undefined, plans: CONVERT_PLANS as { id: string; name: string }[], isConvert: true },
      ...COMPETITORS
        .filter(c => selectedCompetitors.includes(c.id))
        .map(c => ({ name: c.name, formerly: c.formerly, plans: c.plans as { id: string; name: string }[], isConvert: false })),
    ]

    const pages = DIMENSIONS
      .filter(d => selectedDimensions.includes(d.id))
      .map(dim => ({
        dimensionLabel: dim.label,
        cards: COMPARISON_DATA
          .filter(item => item.dimension === dim.id)
          .map(item => ({
            attribute: item.attribute,
            rows: competitorGroups.flatMap((group, groupIdx) =>
              group.plans.map((plan, planIdx) => ({
                competitorName: group.name,
                competitorFormerly: group.formerly,
                planName: plan.name,
                value: item.values[plan.id],
                isConvert: group.isConvert,
                isFirstInGroup: planIdx === 0,
                groupIndex: groupIdx,
              }))
            ),
          })),
      }))

    return {
      pages,
      logoPng,
      generatedAt: today,
      comparingText: buildComparingText(selectedCompetitors),
    }
  };

  const handleExportPdf = async () => {
    setIsExporting(true)
    try {
      const data = await buildPdfData()
      const blob = await pdf(<ComparisonPdfDocument {...data} />).toBlob()

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Convert_Comparison_${data.generatedAt}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 100)
    } finally {
      setIsExporting(false)
    }
  };

  const handlePreviewPdf = async () => {
    setIsPreviewLoading(true)
    try {
      const data = await buildPdfData()
      setPreviewData(data)
    } finally {
      setIsPreviewLoading(false)
    }
  };
  return <>
    <div className="min-h-screen bg-background text-foreground font-sans" style={{
    fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
  }}>
      <div className="h-full">
        <main className="min-h-screen overflow-hidden" style={{
        fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
        // Codex (gpt-6-astra) background, Dec 2026 (previous: /newbgHome.webp), under a 50% cream layer:
        // 0% and 40% were too busy; at 55% the setup cards' glass disappears.
        backgroundImage: 'linear-gradient(rgba(250,250,247,0.5), rgba(250,250,247,0.5)), url(/bg-comparison-glass.webp)',
        backgroundSize: 'cover',
        backgroundPosition: 'center center',
        backgroundRepeat: 'no-repeat',
        backgroundColor: '#FAFAF7'
      }}>
          <AnimatePresence mode="wait">
            {/* ── SETUP SCREEN ── */}
            {!showTable && <motion.div key="setup" initial={{
            opacity: 0,
            y: 10
          }} animate={{
            opacity: 1,
            y: 0
          }} exit={{
            opacity: 0,
            y: -10
          }} className="p-8 md:p-16" style={{
            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
            // No white veil: the background colour has to reach the glass cards.
            backdropFilter: 'blur(0px)',
            minHeight: '100vh'
          }}>
                <div>
                  <img src="/logo.svg" alt="Convert" className="block mb-6" style={{ height: '28px', width: 'auto' }} />
                  <h1 style={{
                fontSize: 'clamp(28px, 3.2vw, 40px)',
                fontWeight: 600,
                color: 'var(--color-ink-900)',
                letterSpacing: isMobile ? '-0.5px' : '-1px',
                marginBottom: '10px',
                lineHeight: 1.15,
                fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
              }}>Select competitors and evaluation dimensions</h1>
                  <p style={{
                fontSize: '17px',
                color: 'var(--color-ink-700)',
                marginBottom: '32px',
                maxWidth: '720px',
                lineHeight: 1.6,
                fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
              }}>Choose which alternatives to benchmark against Convert (baseline), then which dimensions to evaluate. Leave either empty to include all.</p>
                  <div className="flex flex-col gap-5 md:gap-6">
                    {/* Competitors */}
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span style={{
                      fontSize: '15px',
                      fontWeight: 600,
                      color: 'var(--color-ink-900)',
                      fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                    }}>Alternatives</span>
                        <div className="flex gap-2 items-center">
                          <button onClick={selectAllCompetitors} style={{
                        fontSize: '14px',
                        color: '#0066FF',
                        fontWeight: 500,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                      }} className="hover:underline">Select all</button>
                          <span style={{
                        color: 'var(--color-ink-400)'
                      }}>|</span>
                          <button onClick={deselectAllCompetitors} style={{
                        fontSize: '14px',
                        color: '#0066FF',
                        fontWeight: 500,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                      }} className="hover:underline">Deselect all</button>
                        </div>
                      </div>
                      {/* Same grid, padding and check as the Dimensions cards below; only the colour differs
                          (blue = alternatives, violet = dimensions, as in the filter sidebar). */}
                      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {COMPETITORS.map(comp => <button key={comp.id} onClick={() => toggleCompetitor(comp.id)} style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '20px 12px',
                      borderRadius: '12px',
                      border: selectedCompetitors.includes(comp.id) ? '1.5px solid rgba(0,102,255,0.4)' : '1px solid var(--color-ink-400)',
                      background: selectedCompetitors.includes(comp.id) ? 'var(--color-blue-50)' : 'rgba(255,255,255,0.72)',
                      // Unselected = the navbar's glass (rgba .72 + blur 16 saturate 180, shipped on every LP); selected = solid tint.
                      backdropFilter: 'blur(16px) saturate(180%)',
                      WebkitBackdropFilter: 'blur(16px) saturate(180%)',
                      cursor: 'pointer',
                      fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
                      fontSize: '15px',
                      fontWeight: 500,
                      color: selectedCompetitors.includes(comp.id) ? 'var(--color-blue-700)' : 'var(--color-ink-900)',
                      transition: 'all 0.15s',
                      minHeight: '112px',
                      position: 'relative',
                    }} onMouseEnter={e => {
                      const el = e.currentTarget as HTMLButtonElement;
                      if (!selectedCompetitors.includes(comp.id)) el.style.background = 'rgba(255,255,255,0.9)';
                      el.style.transform = 'translateY(-2px)';
                      el.style.boxShadow = '0 6px 18px rgba(0,0,0,0.09)';
                    }} onMouseLeave={e => {
                      const el = e.currentTarget as HTMLButtonElement;
                      if (!selectedCompetitors.includes(comp.id)) el.style.background = 'rgba(255,255,255,0.72)';
                      el.style.transform = '';
                      el.style.boxShadow = '';
                    }}>
                            {selectedCompetitors.includes(comp.id) && <div style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        width: '14px',
                        height: '14px',
                        borderRadius: '4px',
                        background: 'var(--color-blue-600)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                                <Check className="w-2.5 h-2.5" style={{ color: '#ffffff' }} />
                              </div>}
                            <span style={{ textAlign: 'center' }}><CompetitorName comp={comp} noteSize="12px" /></span>
                          </button>)}
                      </div>
                    </div>
                    {/* Dimensions */}
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span style={{
                      fontSize: '15px',
                      fontWeight: 600,
                      color: 'var(--color-ink-900)',
                      fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                    }}>Dimensions</span>
                        <div className="flex gap-2 items-center">
                          <button onClick={selectAllDimensions} style={{
                        fontSize: '14px',
                        color: '#0066FF',
                        fontWeight: 500,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                      }} className="hover:underline">Select all</button>
                          <span style={{
                        color: 'var(--color-ink-400)'
                      }}>|</span>
                          <button onClick={deselectAllDimensions} style={{
                        fontSize: '14px',
                        color: '#0066FF',
                        fontWeight: 500,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                      }} className="hover:underline">Deselect all</button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {DIMENSIONS.map(dim => <button key={dim.id} onClick={() => toggleDimension(dim.id)} style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '10px',
                      padding: '20px 12px',
                      borderRadius: '12px',
                      border: selectedDimensions.includes(dim.id) ? '1.5px solid rgba(109,40,217,0.5)' : '1px solid var(--color-ink-400)',
                      background: selectedDimensions.includes(dim.id) ? 'var(--color-violet-100)' : 'rgba(255,255,255,0.72)',
                      // Unselected = the navbar's glass (rgba .72 + blur 16 saturate 180, shipped on every LP); selected = solid tint.
                      backdropFilter: 'blur(16px) saturate(180%)',
                      WebkitBackdropFilter: 'blur(16px) saturate(180%)',
                      cursor: 'pointer',
                      fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
                      fontSize: '15px',
                      fontWeight: 500,
                      color: selectedDimensions.includes(dim.id) ? 'var(--color-violet-700)' : 'var(--color-ink-900)',
                      transition: 'all 0.15s',
                      position: 'relative',
                      minHeight: '112px',
                    }} onMouseEnter={e => {
                      const el = e.currentTarget as HTMLButtonElement;
                      if (!selectedDimensions.includes(dim.id)) el.style.background = 'rgba(255,255,255,0.9)';
                      el.style.transform = 'translateY(-2px)';
                      el.style.boxShadow = '0 6px 18px rgba(0,0,0,0.09)';
                    }} onMouseLeave={e => {
                      const el = e.currentTarget as HTMLButtonElement;
                      if (!selectedDimensions.includes(dim.id)) el.style.background = 'rgba(255,255,255,0.72)';
                      el.style.transform = '';
                      el.style.boxShadow = '';
                    }}>
                            {selectedDimensions.includes(dim.id) && <div style={{
                        position: 'absolute',
                        top: '8px',
                        right: '8px',
                        width: '14px',
                        height: '14px',
                        borderRadius: '4px',
                        background: 'var(--color-violet-700)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                                <Check className="w-2.5 h-2.5" style={{ color: '#ffffff' }} />
                              </div>}
                            <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '8px',
                        background: selectedDimensions.includes(dim.id) ? 'var(--color-violet-700)' : 'var(--color-violet-100)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        transition: 'background 0.15s'
                      }}>
                                <div style={{ color: selectedDimensions.includes(dim.id) ? '#ffffff' : 'var(--color-violet-700)', display: 'flex' }}>{dim.icon}</div>
                              </div>
                            <span style={{ textAlign: 'center', lineHeight: 1.3 }}>{dim.label}</span>
                          </button>)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-6 md:mt-8 pt-5 md:pt-6" style={{
                borderTop: '1px solid var(--color-ink-300)'
              }}>
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div style={{
                    fontSize: '15px',
                    color: 'var(--color-ink-700)'
                  }}>
                        <strong style={{
                      color: 'var(--color-ink-900)',
                      fontWeight: 600
                    }}>{selectedCompetitors.length === 0 ? 'All' : selectedCompetitors.length}</strong>
                        <span> competitor{selectedCompetitors.length !== 1 ? 's' : ''} · </span>
                        <strong style={{
                      color: 'var(--color-ink-900)',
                      fontWeight: 600
                    }}>{selectedDimensions.length === 0 ? 'All' : selectedDimensions.length}</strong>
                        <span> dimension{selectedDimensions.length !== 1 ? 's' : ''}</span>
                      </div>
                      <button onClick={() => {
                    if (selectedCompetitors.length === 0) setSelectedCompetitors(COMPETITORS.map(c => c.id));
                    if (selectedDimensions.length === 0) setSelectedDimensions(DIMENSIONS.map(d => d.id));
                    setShowTable(true);
                  }} className="btn-primary w-full sm:w-auto">
                        <span>Generate comparison →</span>
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>}

            {/* ── TABLE / COMPARISON SCREEN ── */}
            {showTable && <motion.div key="table" initial={{
            opacity: 0
          }} animate={{
            opacity: 1
          }} className="flex items-center justify-center h-screen p-4" style={{
            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
          }}><div className="flex w-full h-full rounded-xl overflow-hidden border border-ink-200" style={{ maxHeight: 'calc(100vh - 32px)', boxShadow: '0 1px 0 rgba(15,23,42,0.02), 0 12px 32px -16px rgba(76,29,149,0.10)' }}>
                {/* ── MOBILE VIEW ── */}
                {isMobile && <div className="flex-1 flex flex-col overflow-hidden" style={{
              fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
            }}>
                    <MobileFilterDrawer isOpen={mobileFiltersOpen} onClose={() => setMobileFiltersOpen(false)} selectedDimensions={selectedDimensions} selectedCompetitors={selectedCompetitors} toggleDimension={toggleDimension} toggleCompetitor={toggleCompetitor} selectAllDimensions={selectAllDimensions} deselectAllDimensions={deselectAllDimensions} selectAllCompetitors={selectAllCompetitors} deselectAllCompetitors={deselectAllCompetitors} />
                    <MobileComparisonView filteredAttributes={filteredAttributes} selectedCompetitors={selectedCompetitors} onBack={() => setShowTable(false)} onOpenFilters={() => setMobileFiltersOpen(true)} selectedDimensions={selectedDimensions} />
                  </div>}
                {/* ── DESKTOP VIEW ── */}
                {!isMobile && <>
                    {/* Left Sidebar */}
                    <AnimatePresence>
                      {sidebarOpen && <motion.div initial={{
                  width: 0,
                  opacity: 0
                }} animate={{
                  width: 280,
                  opacity: 1
                }} exit={{
                  width: 0,
                  opacity: 0
                }} transition={{
                  duration: 0.2
                }} className="border-r border-ink-300 bg-cream overflow-hidden flex-shrink-0" style={{
                  fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                }}>
                          <div className="p-2 pl-3 border-b border-ink-300 bg-card flex items-center justify-between" style={{ minHeight: '58px', boxSizing: 'border-box' }}>
                            <span className="text-[12px] font-semibold uppercase tracking-[0.1em]" style={{
                      color: 'var(--color-ink-600)',
                      fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                    }}>Filters</span>
                            <button onClick={() => setSidebarOpen(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 10px', background: '#ffffff', border: '1px solid rgba(0,0,0,0.1)', borderRadius: '12px', cursor: 'pointer', color: 'var(--color-ink-700)' }}><CaretLeft style={{ width: '16px', height: '16px' }} /></button>
                          </div>
                          <div className="overflow-y-auto h-full p-3 space-y-6 pb-20">
                            {/* Competitors */}
                            <div>
                              <div className="flex items-center justify-between mb-2">
                                <h3 style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--color-ink-900)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.10em',
                          borderLeft: '2px solid var(--color-ink-900)',
                          paddingLeft: '8px',
                          fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
                          margin: 0
                        }}>Alternatives</h3>
                                <div className="flex gap-1">
                                  <button onClick={selectAllCompetitors} style={{
                            fontSize: '13px',
                            color: '#0066FF',
                            fontWeight: 500,
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                          }} className="hover:underline">All</button>
                                  <span style={{
                            color: 'var(--color-ink-400)'
                          }} className="text-[13px]">|</span>
                                  <button onClick={deselectAllCompetitors} style={{
                            fontSize: '13px',
                            color: '#0066FF',
                            fontWeight: 500,
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                          }} className="hover:underline">None</button>
                                </div>
                              </div>
                              <div className="space-y-1">
                                {COMPETITORS.map(comp => <button key={comp.id} onClick={() => toggleCompetitor(comp.id)} className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-all text-[14px]" style={{
                          border: selectedCompetitors.includes(comp.id) ? '1.5px solid rgba(0,102,255,0.4)' : '1px solid var(--color-ink-300)',
                          background: selectedCompetitors.includes(comp.id) ? 'var(--color-blue-50)' : '#ffffff'
                        }} onMouseEnter={e => {
                          if (!selectedCompetitors.includes(comp.id)) (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-cream-hover)';
                        }} onMouseLeave={e => {
                          if (!selectedCompetitors.includes(comp.id)) (e.currentTarget as HTMLButtonElement).style.background = '#ffffff';
                        }}>
                                    <span className="font-semibold" style={{
                            color: selectedCompetitors.includes(comp.id) ? 'var(--color-blue-700)' : 'var(--color-ink-900)',
                            fontSize: '14px'
                          }}><CompetitorName comp={comp} noteSize="12px" /></span>
                                    {selectedCompetitors.includes(comp.id) && <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 6L5 9L10 3" stroke="var(--color-blue-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                                  </button>)}
                              </div>
                            </div>
                            {/* Dimensions */}
                            <div>
                              <div className="flex items-center justify-between mb-2">
                                <h3 style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--color-ink-900)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.10em',
                          borderLeft: '2px solid var(--color-ink-900)',
                          paddingLeft: '8px',
                          fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
                          margin: 0
                        }}>Dimensions</h3>
                                <div className="flex gap-1">
                                  <button onClick={selectAllDimensions} style={{
                            fontSize: '13px',
                            color: '#0066FF',
                            fontWeight: 500,
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                          }} className="hover:underline">All</button>
                                  <span style={{
                            color: 'var(--color-ink-400)'
                          }} className="text-[13px]">|</span>
                                  <button onClick={deselectAllDimensions} style={{
                            fontSize: '13px',
                            color: '#0066FF',
                            fontWeight: 500,
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: 0,
                            fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                          }} className="hover:underline">None</button>
                                </div>
                              </div>
                              <div className="space-y-1">
                                {DIMENSIONS.map(dim => <button key={dim.id} onClick={() => toggleDimension(dim.id)} className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-all text-[14px]" style={{
                          border: selectedDimensions.includes(dim.id) ? '1.5px solid rgba(109,40,217,0.35)' : '1px solid var(--color-ink-300)',
                          background: selectedDimensions.includes(dim.id) ? 'var(--color-violet-100)' : '#ffffff'
                        }} onMouseEnter={e => {
                          if (!selectedDimensions.includes(dim.id)) (e.currentTarget as HTMLButtonElement).style.background = 'var(--color-cream-hover)';
                        }} onMouseLeave={e => {
                          if (!selectedDimensions.includes(dim.id)) (e.currentTarget as HTMLButtonElement).style.background = '#ffffff';
                        }}>
                                    <div className="flex-shrink-0" style={{
                            color: selectedDimensions.includes(dim.id) ? 'var(--color-violet-700)' : 'var(--color-blue-600)'
                          }}>{dim.icon}</div>
                                    <span className="font-semibold truncate" style={{
                            color: selectedDimensions.includes(dim.id) ? 'var(--color-violet-700)' : 'var(--color-ink-700)',
                            fontSize: '14px'
                          }}>{dim.label}</span>
                                  </button>)}
                              </div>
                            </div>
                          </div>
                        </motion.div>}
                    </AnimatePresence>
                    {/* Desktop Table Area */}
                    <div className="flex-1 flex flex-col overflow-hidden" style={{
                fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
              }}>
                      {/* Top Bar */}
                      <div className="p-2 border-b border-ink-300 bg-card flex items-center justify-between flex-shrink-0" style={{ minHeight: '58px', boxSizing: 'border-box' }}>
                        {!sidebarOpen ? <button onClick={() => setSidebarOpen(true)} className="btn-secondary btn-sm">
                            <SlidersHorizontal style={{
                      width: '16px',
                      height: '16px',
                      color: 'var(--color-ink-700)',
                      flexShrink: 0
                    }} />
                            <span>Show Filters</span>
                          </button> : <div />}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div className="text-[12px] text-ink-600 font-semibold uppercase tracking-wide" style={{
                    fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                  }}>
                            <span className="text-foreground">{tableRows.length}</span>
                            <span> attributes • </span>
                            <span className="text-foreground">{3 + totalCompetitorColumns}</span>
                            <span> columns</span>
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button onClick={handlePreviewPdf} disabled={isPreviewLoading} className="btn-secondary btn-sm">
                              <span>{isPreviewLoading ? 'Loading…' : 'Preview PDF'}</span>
                            </button>
                            <button onClick={handleExportPdf} disabled={isExporting} className="btn-primary btn-sm">
                              <span>{isExporting ? 'Exporting...' : 'Export PDF'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                      {/* Toolbar — dimension tabs, the shipped .pt-ptabs pill tabs
                          (kameleoon-alternative head-to-head). Placement: a bar above the table, not centred. */}
                      <div className="cmp-toolbar">
                        <div className="pt-ptabs" role="tablist" aria-label="Dimensions">
                          {[{ id: 'all' as const, label: 'All' }, ...tabDims.map(d => ({ id: d.id, label: d.label }))].map(t => <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} className={cn('pt-ptab', activeTab === t.id && 'is-active')} onClick={() => {
                      setActiveTab(t.id);
                      tableScrollRef.current?.scrollTo({ top: 0 });
                    }}>{t.label}</button>)}
                        </div>
                      </div>
                      {/* Table — .pt-cmp skin (kameleoon-alternative head-to-head): cream head row, violet Convert
                          columns, ink-200 hairlines, no zebra. Edge fades = its .is-scroll::after cue. */}
                      <div className="flex-1 relative" style={{ minHeight: 0 }}>
                      <div ref={setTableScrollEl} onScroll={updateScrollCues} className="absolute inset-0 overflow-auto" style={{ backgroundColor: 'var(--color-ink-100)' }}>
                        <table className="cmp-table" style={{
                    tableLayout: 'fixed',
                    borderCollapse: 'separate',
                    borderSpacing: 0,
                    fontSize: '14px',
                    width: `${ATTR_COL_W + 3 * PLAN_COL_W + totalCompetitorColumns * PLAN_COL_W}px`,
                    fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif'
                  }}>
                          <thead>
                            <tr>
                              <th className="sticky top-0 left-0 z-[70] px-3 py-2 text-left" style={{
                          width: ATTR_COL_W,
                          minWidth: ATTR_COL_W,
                          maxWidth: ATTR_COL_W,
                          backgroundColor: 'var(--color-cream)',
                          borderBottom: CMP_HAIRLINE,
                          borderRight: CMP_HAIRLINE,
                          boxShadow: PIN_EDGE_SHADOW,
                          verticalAlign: 'bottom'
                        }}>
                                <span style={{ ...CMP_HEAD_LABEL, color: 'var(--color-ink-600)' }}>Attribute</span>
                              </th>
                              {CONVERT_PLANS.map((plan, idx) => {
                          const isPinned = pinnedConvert.includes(plan.id);
                          const noRoom = !isPinned && pinnedConvert.length >= maxPins;
                          return <th key={plan.id} className={cn('sticky top-0 p-2 text-center', isPinned ? 'z-[65]' : 'z-[60]')} style={{
                          width: PLAN_COL_W,
                          minWidth: PLAN_COL_W,
                          maxWidth: PLAN_COL_W,
                          left: isPinned ? pinLeft(plan.id) : undefined,
                          backgroundColor: 'var(--color-violet-100)',
                          borderBottom: CMP_HAIRLINE,
                          borderRight: idx === 2 ? CMP_GROUP_LINE : CMP_HAIRLINE,
                          boxShadow: plan.id === lastPinned ? PIN_EDGE_SHADOW : undefined,
                          verticalAlign: 'bottom'
                        }}>
                                  <button type="button" className="cmp-pin" onClick={() => togglePin(plan.id)} disabled={noRoom} aria-pressed={isPinned} aria-label={`${isPinned ? 'Unpin' : 'Pin'} Convert ${plan.name}`} title={noRoom ? 'Widen the window to pin another column' : `${isPinned ? 'Unpin' : 'Pin'} Convert ${plan.name}`}>
                                    <PushPin weight={isPinned ? 'fill' : 'regular'} style={{ width: '16px', height: '16px' }} />
                                  </button>
                                  <div style={{ ...CMP_HEAD_LABEL, color: 'var(--color-violet-800)', marginBottom: '2px' }}>Convert</div>
                                  <div style={{
                            fontSize: '16px',
                            fontWeight: 600,
                            color: 'var(--color-ink-900)',
                            letterSpacing: '-0.3px'
                          }}>{plan.name}</div>
                                </th>;
                        })}
                              {selectedCompetitors.map(compId => {
                          const comp = COMPETITORS.find(c => c.id === compId);
                          if (!comp) return null;
                          return comp.plans.map((plan, planIdx) => <th key={`${compId}-${plan.id}`} className="sticky top-0 p-2 text-center z-[60]" style={{
                            width: PLAN_COL_W,
                            minWidth: PLAN_COL_W,
                            maxWidth: PLAN_COL_W,
                            backgroundColor: 'var(--color-cream)',
                            borderBottom: CMP_HAIRLINE,
                            borderRight: planIdx === comp.plans.length - 1 ? CMP_GROUP_LINE : CMP_HAIRLINE,
                            verticalAlign: 'bottom'
                          }}>
                                    <div style={{ ...CMP_HEAD_LABEL, color: 'var(--color-ink-600)', marginBottom: '2px' }}><CompetitorName comp={comp} noteSize="12px" /></div>
                                    <div style={{
                              fontSize: '16px',
                              fontWeight: 600,
                              color: 'var(--color-ink-900)',
                              letterSpacing: '-0.3px'
                            }}>{plan.name || '\u00A0'}</div>
                                  </th>);
                        })}
                            </tr>
                          </thead>
                          <tbody>
                            {tableRows.map(attr => <tr key={attr.attribute}>
                                <td className="cmp-td sticky left-0 z-30 px-3 py-2.5 text-[14px] font-semibold text-foreground" style={{
                          width: ATTR_COL_W,
                          minWidth: ATTR_COL_W,
                          maxWidth: ATTR_COL_W,
                          borderBottom: CMP_HAIRLINE,
                          borderRight: CMP_HAIRLINE,
                          boxShadow: PIN_EDGE_SHADOW
                        }}>
                                  <div className="flex items-start gap-1">
                                    <span className="leading-snug">{attr.attribute}</span>
                                    {attr.tooltip && <div className="mt-0.5 flex-shrink-0"><InlineTooltip content={attr.tooltip} /></div>}
                                  </div>
                                </td>
                                {CONVERT_PLANS.map((plan, planIdx) => <td key={plan.id} className={cn('cmp-td cmp-td--convert px-2 py-2.5 text-center', pinnedConvert.includes(plan.id) && 'sticky z-20')} style={{
                          width: PLAN_COL_W,
                          minWidth: PLAN_COL_W,
                          maxWidth: PLAN_COL_W,
                          left: pinnedConvert.includes(plan.id) ? pinLeft(plan.id) : undefined,
                          borderBottom: CMP_HAIRLINE,
                          borderRight: planIdx === 2 ? CMP_GROUP_LINE : CMP_HAIRLINE,
                          boxShadow: plan.id === lastPinned ? PIN_EDGE_SHADOW : undefined
                        }}>
                                    <ValueCell value={attr.values[plan.id] ?? 'Not disclosed'} isConvertCol={true} />
                                  </td>)}
                                {selectedCompetitors.map(compId => {
                          const comp = COMPETITORS.find(c => c.id === compId);
                          if (!comp) return null;
                          return comp.plans.map((plan, planIdx) => <td key={`${compId}-${plan.id}`} className="cmp-td px-2 py-2.5 text-center" style={{
                            width: PLAN_COL_W,
                            minWidth: PLAN_COL_W,
                            maxWidth: PLAN_COL_W,
                            borderBottom: CMP_HAIRLINE,
                            borderRight: planIdx === comp.plans.length - 1 ? CMP_GROUP_LINE : CMP_HAIRLINE
                          }}>
                                      <ValueCell value={attr.values[plan.id] ?? 'Unknown'} isConvertCol={false} />
                                    </td>);
                        })}
                              </tr>)}
                          </tbody>
                        </table>
                      </div>
                        {/* Edge fades: more columns to the right / more rows below. Offset by the scrollbar so it stays visible. */}
                        <div aria-hidden style={{ position: 'absolute', left: 0, right: scrollCues.barY, bottom: scrollCues.barX, height: '56px', background: 'linear-gradient(rgba(255,255,255,0), var(--color-ink-100) 85%)', pointerEvents: 'none', opacity: scrollCues.bottom ? 1 : 0, transition: 'opacity .2s', zIndex: 80 }} />
                        <div aria-hidden style={{ position: 'absolute', top: 0, right: scrollCues.barY, bottom: scrollCues.barX, width: '56px', background: 'linear-gradient(90deg, rgba(255,255,255,0), var(--color-ink-100) 85%)', pointerEvents: 'none', opacity: scrollCues.right ? 1 : 0, transition: 'opacity .2s', zIndex: 80 }} />
                      </div>
                      {/* Footer */}
                      <div className="px-3 py-2 flex items-center justify-between gap-4 flex-shrink-0" style={{
                  borderTop: '1px solid var(--color-ink-300)',
                  backgroundColor: '#ffffff'
                }}>
                        {/* Value key: the muted italic answers, each with its meaning on hover */}
                        <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
                          {VALUE_KEY.map(k => <span key={k.term} className="inline-flex items-center gap-1 text-[12px] italic text-ink-600">
                              {k.term}
                              <InlineTooltip content={k.meaning} />
                            </span>)}
                        </div>
                        <span style={{
                    flexShrink: 0,
                    fontSize: '12px',
                    color: 'var(--color-ink-600)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em'
                  }}>© {new Date().getFullYear()} Convert</span>
                      </div>
                    </div>
                  </>}
              </div></motion.div>}
          </AnimatePresence>
        </main>
      </div>
    </div>
    {previewData && (
      <div
        onClick={() => setPreviewData(null)}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(42, 52, 66, 0.75)',
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          padding: '24px',
          fontFamily: 'Geist, ui-sans-serif, system-ui, sans-serif',
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            background: '#ffffff',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
          }}
        >
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 20px',
            borderBottom: '1px solid var(--color-ink-300)',
            background: 'var(--color-cream)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--color-ink-900)' }}>PDF Preview</span>
              <span style={{ fontSize: '14px', color: 'var(--color-ink-600)' }}>
                {previewData.pages.length} page{previewData.pages.length === 1 ? '' : 's'} · {previewData.pages.reduce((acc, p) => acc + p.cards.length, 0)} cards
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={handleExportPdf}
                disabled={isExporting}
                className="btn-primary btn-sm"
              >
                {isExporting ? 'Exporting…' : 'Download PDF'}
              </button>
              <button
                onClick={() => setPreviewData(null)}
                className="btn-secondary btn-sm"
              >
                Close
              </button>
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0, background: 'var(--color-ink-800)' }}>
            <PDFViewer width="100%" height="100%" showToolbar style={{ border: 'none' }}>
              <ComparisonPdfDocument {...previewData} />
            </PDFViewer>
          </div>
        </div>
      </div>
    )}
  </>;
};