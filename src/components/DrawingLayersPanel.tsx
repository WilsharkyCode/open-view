'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Trash2, X } from 'lucide-react';
import { Drawing } from '@/types/trading';
import { getDrawingToolMeta } from '@/lib/drawingTools';

interface DrawingLayersPanelProps {
  drawings: Drawing[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onToggleHidden: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

/** Object tree for the current chart's drawings. */
export default function DrawingLayersPanel({
  drawings,
  activeId,
  onSelect,
  onToggleHidden,
  onDelete,
  onClose,
}: DrawingLayersPanelProps) {
  // Portals need a DOM, so render nothing during SSR.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed left-[52px] top-[60px] z-[9998] w-[248px] rounded-lg border border-[#363a45] bg-[#1e222d]/97 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#b2b5be]">
          Objects ({drawings.length})
        </span>
        <button
          type="button"
          title="Close object tree"
          onClick={onClose}
          className="rounded p-0.5 text-[#787b86] hover:bg-[#2a2e39] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="max-h-[320px] overflow-y-auto py-1">
        {drawings.length === 0 && (
          <div className="px-3 py-6 text-center text-[11px] text-[#787b86]">
            No drawings on this chart
          </div>
        )}
        {drawings
          .slice()
          .reverse()
          .map((drawing) => (
            <div
              key={drawing.id}
              onClick={() => onSelect(drawing.id)}
              className={`group flex cursor-pointer items-center gap-2 px-2 py-1.5 text-[11px] transition-colors ${
                drawing.id === activeId
                  ? 'bg-[#2962ff]/20 text-white'
                  : 'text-[#b2b5be] hover:bg-[#2a2e39]'
              } ${drawing.hidden ? 'opacity-50' : ''}`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ background: drawing.color }}
              />
              <span className="flex-1 truncate">
                {getDrawingToolMeta(drawing.type).label}
              </span>
              <button
                type="button"
                title={drawing.hidden ? 'Show drawing' : 'Hide drawing'}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleHidden(drawing.id);
                }}
                className="rounded p-0.5 text-[#787b86] hover:text-white"
              >
                {drawing.hidden ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                title="Delete drawing"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(drawing.id);
                }}
                className="rounded p-0.5 text-[#787b86] hover:text-[#f23645]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
      </div>
    </div>,
    document.body
  );
}
