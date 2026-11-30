'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eraser,
  Ruler,
  Shapes,
  Trash2,
  Undo2,
} from 'lucide-react';
import { DrawingTool, DrawingType } from '@/types/trading';
import {
  DRAWING_GROUP_LABELS,
  DRAWING_TOOLS,
  DrawingGroup,
  isDrawingType,
} from '@/lib/drawingTools';

interface DrawingToolbarProps {
  activeTool: DrawingTool;
  drawingsCount: number;
  hasSelection: boolean;
  onSelectTool: (tool: DrawingTool) => void;
  onUndo: () => void;
  onDeleteSelected: () => void;
  onClearAll: () => void;
}

const GROUPS: DrawingGroup[] = ['lines', 'channels', 'pitchforks'];

/** Compact 18x18 line glyphs, one per drawing tool. */
const GLYPHS: Record<DrawingType, React.ReactNode> = {
  trendline: (
    <>
      <path d="M3 14 L15 4" />
      <circle cx="3" cy="14" r="1.5" />
      <circle cx="15" cy="4" r="1.5" />
    </>
  ),
  ray: (
    <>
      <path d="M3 14 L14.2 4.7" />
      <path d="M11.4 4.2 L14.6 4.3 L14.2 7.5" />
      <circle cx="3" cy="14" r="1.5" />
    </>
  ),
  infoLine: (
    <>
      <path d="M3 14 L15 4" />
      <circle cx="3" cy="14" r="1.5" />
      <circle cx="15" cy="4" r="1.5" />
      <rect x="7.2" y="7.2" width="3.6" height="3.6" rx="0.8" />
    </>
  ),
  extendedLine: (
    <>
      <path d="M2 15 L16 3" />
      <circle cx="6" cy="12" r="1.5" />
      <circle cx="12" cy="6" r="1.5" />
    </>
  ),
  trendAngle: (
    <>
      <path d="M3 14 H15" />
      <path d="M3 14 L13 4" />
      <path d="M8.5 14 A5.5 5.5 0 0 0 7 10" />
    </>
  ),
  horizontal: (
    <>
      <path d="M2 9 H16" />
      <circle cx="9" cy="9" r="1.5" />
    </>
  ),
  horizontalRay: (
    <>
      <path d="M3 9 H14" />
      <path d="M12.4 6.6 L15.6 9 L12.4 11.4" />
      <circle cx="3" cy="9" r="1.5" />
    </>
  ),
  vertical: (
    <>
      <path d="M9 2 V16" />
      <circle cx="9" cy="9" r="1.5" />
    </>
  ),
  crossline: (
    <>
      <path d="M2 9 H16" />
      <path d="M9 2 V16" />
    </>
  ),
  parallelChannel: (
    <>
      <path d="M3 13 L12 4" />
      <path d="M6 16 L15 7" />
      <circle cx="3" cy="13" r="1.3" />
      <circle cx="12" cy="4" r="1.3" />
    </>
  ),
  regressionTrend: (
    <>
      <path d="M3 12 L15 5" />
      <path d="M3 8.5 L15 1.5" />
      <path d="M3 15.5 L15 8.5" />
    </>
  ),
  flatTopBottom: (
    <>
      <path d="M3 5 H15" />
      <path d="M3 13 L15 11" />
      <path d="M3 5 V13" />
      <path d="M15 5 V11" />
    </>
  ),
  disjointChannel: (
    <>
      <path d="M2 12 L8 6" />
      <path d="M9 15 L15 9" />
      <circle cx="2" cy="12" r="1.3" />
      <circle cx="8" cy="6" r="1.3" />
    </>
  ),
  pitchfork: (
    <>
      <path d="M3 15 L13 3" />
      <path d="M9 15.5 L13 3" />
      <path d="M15 14 L13 3" />
    </>
  ),
  schiffPitchfork: (
    <>
      <path d="M3 15 L13 3" />
      <path d="M8 15.5 L13 3" />
      <path d="M14 13 L13 3" />
    </>
  ),
  modifiedSchiffPitchfork: (
    <>
      <path d="M5 15 L13 3" />
      <path d="M10 15.5 L13 3" />
      <path d="M15 12 L13 3" />
    </>
  ),
  insidePitchfork: (
    <>
      <path d="M6 15 L13 3" />
      <path d="M10 15.5 L13 3" />
      <path d="M15 10 L13 3" />
    </>
  ),
};

function ToolGlyph({ type }: { type: DrawingType }) {
  return (
    <svg
      viewBox="0 0 18 18"
      className="h-[18px] w-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {GLYPHS[type]}
    </svg>
  );
}

export default function DrawingToolbar({
  activeTool,
  drawingsCount,
  hasSelection,
  onSelectTool,
  onUndo,
  onDeleteSelected,
  onClearAll,
}: DrawingToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeIsDrawing = isDrawingType(activeTool);

  // Close the tool menu on Escape or a click outside
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [menuOpen]);

  // Reflect keyboard tool switches in the menu button state
  const railHighlighted = activeIsDrawing || menuOpen;

  const railButton = (
    id: DrawingTool,
    label: string,
    shortcut: string,
    icon: React.ReactNode
  ) => {
    const active = activeTool === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelectTool(id)}
        title={`${label} (${shortcut})`}
        className={`group relative flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
          active
            ? 'bg-[#2962ff]/20 text-[#2962ff]'
            : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white'
        }`}
      >
        {icon}
        {active && (
          <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#2962ff]" />
        )}
      </button>
    );
  };

  return (
    <aside className="relative flex w-12 shrink-0 flex-col items-center justify-between border-r border-[#2a2e39] bg-[#131722] py-2 select-none">
      <div className="flex flex-col items-center gap-1">
        {railButton('cursor', 'Crosshair / Pan', 'Esc', <Crosshair className="h-4 w-4" />)}
        {railButton('ruler', 'Ruler (Measure A to B)', 'R', <Ruler className="h-4 w-4" />)}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            title="Drawing tools"
            className={`group relative flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
              railHighlighted
                ? 'bg-[#2962ff]/20 text-[#2962ff]'
                : 'text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white'
            }`}
          >
            <Shapes className="h-4 w-4" />
            {railHighlighted && (
              <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#2962ff]" />
            )}
          </button>

          {menuOpen && (
            <div
              className="absolute left-full top-0 z-50 ml-1 max-h-[calc(100vh-24px)] w-64 overflow-y-auto rounded-lg border border-[#2a2e39] bg-[#1a1e27] py-1.5 shadow-2xl"
              onContextMenu={(e) => e.preventDefault()}
            >
              {GROUPS.map((group, groupIndex) => {
                const tools = DRAWING_TOOLS.filter((tool) => tool.group === group);
                if (tools.length === 0) return null;

                return (
                  <div
                    key={group}
                    className={groupIndex > 0 ? 'mt-1 border-t border-[#2a2e39] pt-1' : ''}
                  >
                    <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#787b86]">
                      {DRAWING_GROUP_LABELS[group]}
                    </div>
                    {tools.map((tool) => {
                      const active = activeTool === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => {
                            onSelectTool(tool.id);
                            setMenuOpen(false);
                          }}
                          className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] transition-colors ${
                            active
                              ? 'bg-[#2962ff]/15 text-white'
                              : 'text-[#d1d4dc] hover:bg-[#2a2e39]'
                          }`}
                        >
                          <span
                            className={`shrink-0 ${
                              active ? 'text-[#2962ff]' : 'text-[#b2b5be]'
                            }`}
                          >
                            <ToolGlyph type={tool.id} />
                          </span>
                          <span className="flex-1 truncate">{tool.label}</span>
                          {tool.shortcut && (
                            <span className="shrink-0 font-mono text-[10px] text-[#787b86]">
                              {tool.shortcut}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center gap-1">
        {hasSelection && (
          <button
            type="button"
            onClick={onDeleteSelected}
            title="Delete selected drawing (Del)"
            className="flex h-9 w-9 items-center justify-center rounded-md bg-[#f23645]/15 text-[#f23645] hover:bg-[#f23645]/25 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onUndo}
          disabled={drawingsCount === 0}
          title="Undo last drawing"
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#b2b5be] hover:bg-[#2a2e39] hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onClearAll}
          disabled={drawingsCount === 0}
          title="Clear all drawings"
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#b2b5be] hover:bg-[#f23645]/15 hover:text-[#f23645] disabled:opacity-30 disabled:pointer-events-none transition-colors"
        >
          <Eraser className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
