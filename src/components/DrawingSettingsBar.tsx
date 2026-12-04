'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical, Lock, LockOpen, Trash2, X } from 'lucide-react';
import { Drawing } from '@/types/trading';

interface DrawingSettingsBarProps {
  drawing: Drawing;
  initialPosition?: { x: number; y: number };
  onChange: (drawing: Drawing) => void;
  onDelete: () => void;
  onDeselect: () => void;
}

const COLORS = ['#2962ff', '#f59e0b', '#089981', '#f23645', '#a855f7', '#38bdf8', '#ffffff', '#787b86'];
const WIDTHS = [1, 2, 3, 4];
const STYLES: Array<{ value: NonNullable<Drawing['lineStyle']>; label: string; dash: string }> = [
  { value: 'solid', label: 'Line', dash: 'solid' },
  { value: 'dashed', label: 'Dashed line', dash: 'dashed' },
  { value: 'dotted', label: 'Dotted line', dash: 'dotted' },
];

// Build the inline border style used to preview a line's color, width and dash.
function lineSample(color: string, width: number, dash: string) {
  return {
    borderTop: `${Math.max(1, Math.min(4, width))}px ${dash} ${color}`,
  } as React.CSSProperties;
}

/** Floating toolbar shown only while a drawing is selected. */
export default function DrawingSettingsBar({
  drawing,
  initialPosition,
  onChange,
  onDelete,
  onDeselect,
}: DrawingSettingsBarProps) {
  // Floating position and which color/width/style dropdown is currently open.
  const [position, setPosition] = useState(initialPosition ?? { x: 62, y: 60 });
  const [openMenu, setOpenMenu] = useState<'color' | 'width' | 'style' | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  // Close the open dropdown when the user clicks elsewhere.
  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', closeOnOutside);
    return () => document.removeEventListener('mousedown', closeOnOutside);
  }, []);

  // Drag the toolbar grip, clamping its position to the viewport.
  const startDrag = (event: React.PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = { ...position };
    const width = barRef.current?.offsetWidth ?? 420;
    const height = barRef.current?.offsetHeight ?? 40;

    const onMove = (e: PointerEvent) => {
      setPosition({
        x: Math.max(4, Math.min(origin.x + e.clientX - startX, window.innerWidth - width - 4)),
        y: Math.max(4, Math.min(origin.y + e.clientY - startY, window.innerHeight - height - 4)),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const patch = (changes: Partial<Drawing>) => onChange({ ...drawing, ...changes });

  // Portals need a DOM, so render nothing during SSR.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={barRef}
      className="fixed z-[9999] flex items-center gap-0.5 rounded-lg border border-[#363a45] bg-[#1e222d]/95 px-1 py-1 text-[#b2b5be] shadow-2xl backdrop-blur"
      style={{ top: position.y, left: position.x }}
    >
      <span
        onPointerDown={startDrag}
        title="Drag toolbar"
        className="flex h-7 w-4 cursor-grab items-center justify-center text-[#787b86] active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </span>

      {/* Color */}
      <div className="relative">
        <button
          type="button"
          title="Line color"
          onClick={() => setOpenMenu(openMenu === 'color' ? null : 'color')}
          className="flex h-7 items-center gap-1 rounded px-1.5 hover:bg-[#2a2e39]"
        >
          <span className="h-3.5 w-3.5 rounded-sm" style={{ background: drawing.color }} />
        </button>
        {openMenu === 'color' && (
          <div
            className="absolute left-0 top-full z-10 mt-1 grid grid-cols-4 rounded-md border border-[#363a45] bg-[#1e222d] p-2 shadow-xl"
            style={{ width: 108, gap: 4 }}
          >
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                onClick={() => {
                  patch({ color });
                  setOpenMenu(null);
                }}
                className={`rounded-sm border ${
                  drawing.color === color ? 'border-white' : 'border-transparent'
                }`}
                style={{ background: color, width: 20, height: 20 }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Line width */}
      <div className="relative">
        <button
          type="button"
          title="Line width"
          onClick={() => setOpenMenu(openMenu === 'width' ? null : 'width')}
          className="flex h-7 min-w-[46px] items-center justify-center gap-1 rounded px-1.5 hover:bg-[#2a2e39]"
        >
          <span className="w-4" style={lineSample(drawing.color, drawing.lineWidth, drawing.lineStyle === 'dotted' ? 'dotted' : drawing.lineStyle === 'dashed' ? 'dashed' : 'solid')} />
          <span className="text-[10px] tabular-nums">{drawing.lineWidth}px</span>
        </button>
        {openMenu === 'width' && (
          <div className="absolute left-0 top-full z-10 mt-1 w-28 rounded-md border border-[#363a45] bg-[#1e222d] py-1 shadow-xl">
            {WIDTHS.map((width) => (
              <button
                key={width}
                type="button"
                onClick={() => {
                  patch({ lineWidth: width });
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center gap-2 px-2 py-1.5 text-[11px] hover:bg-[#2a2e39] ${
                  drawing.lineWidth === width ? 'bg-[#2962ff]/20 text-white' : ''
                }`}
              >
                <span className="w-5" style={lineSample(drawing.color, width, 'solid')} />
                {width}px
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Line style */}
      <div className="relative">
        <button
          type="button"
          title="Line style"
          onClick={() => setOpenMenu(openMenu === 'style' ? null : 'style')}
          className="flex h-7 w-8 items-center justify-center rounded hover:bg-[#2a2e39]"
        >
          <span className="w-5" style={lineSample(drawing.color, drawing.lineWidth, drawing.lineStyle === 'dotted' ? 'dotted' : drawing.lineStyle === 'dashed' ? 'dashed' : 'solid')} />
        </button>
        {openMenu === 'style' && (
          <div className="absolute left-0 top-full z-10 mt-1 w-36 rounded-md border border-[#363a45] bg-[#1e222d] py-1 shadow-xl">
            {STYLES.map((style) => (
              <button
                key={style.value}
                type="button"
                onClick={() => {
                  patch({ lineStyle: style.value });
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center gap-2 px-2 py-1.5 text-[11px] hover:bg-[#2a2e39] ${
                  (drawing.lineStyle ?? 'solid') === style.value ? 'bg-[#2962ff]/20 text-white' : ''
                }`}
              >
                <span className="w-6" style={lineSample(drawing.color, 2, style.dash)} />
                {style.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <span className="mx-0.5 h-4 w-px bg-[#363a45]" />

      <button
        type="button"
        title={drawing.locked ? 'Unlock drawing' : 'Lock drawing'}
        onClick={() => patch({ locked: !drawing.locked })}
        className={`flex h-7 w-7 items-center justify-center rounded hover:bg-[#2a2e39] ${
          drawing.locked ? 'text-[#2962ff]' : ''
        }`}
      >
        {drawing.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        title="Delete drawing"
        onClick={onDelete}
        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#2a2e39] hover:text-[#f23645]"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title="Deselect"
        onClick={onDeselect}
        className="flex h-7 w-6 items-center justify-center rounded hover:bg-[#2a2e39]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>,
    document.body
  );
}
