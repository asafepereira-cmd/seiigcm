import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import { Button } from './ui/button';

const WIDTH = 794;
const clamp = (value: number) => Math.max(0.3, Math.min(2, value));

/** An independently scrollable A4 surface; selection never scrolls the outer page. */
export function DocumentCanvas({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const [zoom, setZoom] = useState(1);
  const [height, setHeight] = useState(1123);
  const fit = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    const next = clamp((el.clientWidth - 32) / WIDTH);
    zoomRef.current = next; setZoom(next);
    el.scrollLeft = 0;
  }, []);
  const change = useCallback((value: number, x?: number, y?: number) => {
    const el = viewport.current;
    if (!el) return;
    const next = clamp(value), old = zoomRef.current;
    const px = x ?? el.clientWidth / 2, py = y ?? el.clientHeight / 2;
    const left = (el.scrollLeft + px) * next / old - px;
    const top = (el.scrollTop + py) * next / old - py;
    zoomRef.current = next; setZoom(next);
    requestAnimationFrame(() => { el.scrollLeft = left; el.scrollTop = top; });
  }, []);
  useEffect(() => {
    const el = viewport.current, page = sheet.current;
    if (!el || !page) return;
    fit();
    const observer = new ResizeObserver(() => setHeight(page.offsetHeight));
    observer.observe(page);
    let previous = 0;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      change(zoomRef.current * Math.exp(-dy * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
    };
    const pinch = (event: TouchEvent) => {
      const a = event.touches[0], b = event.touches[1];
      if (!a || !b) { previous = 0; return; }
      event.preventDefault();
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const rect = el.getBoundingClientRect();
      if (previous > 0) change(zoomRef.current * distance / previous, (a.clientX + b.clientX) / 2 - rect.left, (a.clientY + b.clientY) / 2 - rect.top);
      previous = distance;
    };
    const end = () => { previous = 0; };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', pinch, { passive: false });
    el.addEventListener('touchmove', pinch, { passive: false });
    el.addEventListener('touchend', end);
    return () => { observer.disconnect(); el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', pinch); el.removeEventListener('touchmove', pinch); el.removeEventListener('touchend', end); };
  }, [change, fit]);
  return <div className="flex h-[72svh] min-h-96 flex-none flex-col overflow-hidden sm:h-auto sm:min-h-0 sm:flex-1 rounded-md border bg-muted">
    <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-card px-2 py-1" role="toolbar" aria-label="Zoom da folha">
      <Button size="icon" variant="ghost" aria-label="Diminuir zoom" onClick={() => change(zoomRef.current / 1.15)}><Minus className="size-4" /></Button>
      <output className="w-12 text-center text-xs" aria-label="Zoom atual">{Math.round(zoom * 100)}%</output>
      <Button size="icon" variant="ghost" aria-label="Aumentar zoom" onClick={() => change(zoomRef.current * 1.15)}><Plus className="size-4" /></Button>
      <Button size="sm" variant="ghost" onClick={fit}><Scan className="size-4" />Ajustar à tela</Button>
    </div>
    <div ref={viewport} data-testid="document-canvas" className="min-h-0 flex-1 overflow-auto overscroll-contain p-4" style={{ overflowAnchor: 'none' }}>
      <div className="mx-auto" style={{ width: WIDTH * zoom, height: height * zoom }}>
        <div ref={sheet} style={{ width: WIDTH, minHeight: 1123, transform: `scale(${zoom})`, transformOrigin: 'top left' }}>{children}</div>
      </div>
    </div>
  </div>;
}