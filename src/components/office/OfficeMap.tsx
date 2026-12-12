'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useChatDock } from '@/context/ChatDockContext';

export interface OfficeAgentItem {
  id: string;
  name: string;
  roleTitle: string;
  roleCode: string;
  modelId: string;
  zone: string;
  status: string;
  energy: number;
  morale: number;
  color: string;
}

export interface OfficeDeskItem {
  id: string;
  label: string;
  agentId: string;
  x: number;
  y: number;
  isOccupied: boolean;
}

interface OfficeMapProps {
  agents: OfficeAgentItem[];
  desks: OfficeDeskItem[];
  onMoveAgent?: (agentId: string, targetZone: string, position?: { x: number; y: number }) => Promise<void> | void;
  onOpenChat?: (agentId: string) => void;
}

function toIso(gx: number, gy: number, originX = 475, originY = 72) {
  const cos30 = 0.866;
  const sin30 = 0.5;
  return {
    x: originX + (gx - gy) * cos30,
    y: originY + (gx + gy) * sin30,
  };
}

function isoPolygon(
  x: number,
  y: number,
  w: number,
  h: number,
  originX = 475,
  originY = 72
) {
  const p1 = toIso(x, y, originX, originY);
  const p2 = toIso(x + w, y, originX, originY);
  const p3 = toIso(x + w, y + h, originX, originY);
  const p4 = toIso(x, y + h, originX, originY);
  return `${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`;
}

function getDeskGridLayout(totalDesks: number) {
  const cols = 3;
  const rows = Math.max(2, Math.ceil(totalDesks / cols));
  const areaX = 36;
  const areaY = 136;
  const areaW = 228;
  const areaH = 260;
  const padX = 14;
  const padY = 24;
  const gapX = 12;
  const gapY = 12;
  const deskW = 58;
  const deskH = 30;

  return { cols, rows, areaX, areaY, areaW, areaH, padX, padY, gapX, gapY, deskW, deskH };
}

type SvgPoint = { x: number; y: number };

function isoPoints(x: number, y: number, w: number, h: number): SvgPoint[] {
  return [
    toIso(x, y),
    toIso(x + w, y),
    toIso(x + w, y + h),
    toIso(x, y + h),
  ];
}

function pointInPolygon(point: SvgPoint, polygon: SvgPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    const intersects =
      (a.y > point.y) !== (b.y > point.y) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || 0.000001) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function fromIso(point: SvgPoint): SvgPoint {
  const dx = (point.x - 475) / 0.866;
  const dy = (point.y - 72) / 0.5;
  return { x: (dx + dy) / 2, y: (dy - dx) / 2 };
}

function getSvgPoint(clientX: number, clientY: number, svg: SVGSVGElement): SvgPoint {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 960,
    y: ((clientY - rect.top) / rect.height) * 510,
  };
}

function getDropZone(point: SvgPoint): string | null {
  const zones = [
    { id: 'desk', polygon: isoPoints(36, 136, 228, 260) },
    { id: 'cafeteria', polygon: isoPoints(28, 28, 185, 96) },
    { id: 'boardroom', polygon: isoPoints(224, 28, 218, 102) },
    { id: 'lazy_room', polygon: isoPoints(274, 142, 168, 160) },
  ];
  return zones.find((zone) => pointInPolygon(point, zone.polygon))?.id ?? null;
}

const ZONE_LABELS: Record<string, string> = {
  desk: 'المكتب',
  boardroom: 'طاولة الاجتماعات',
  cafeteria: 'الكافيتريا',
  lazy_room: 'اللايزي روم',
};

const AGENT_ACCENTS: Record<string, { ring: string; fill: string }> = {
  ops_lead: { ring: '#fbbf24', fill: '#f59e0b' },
  elaraby_sys: { ring: '#38bdf8', fill: '#0284c7' },
  idea_scout: { ring: '#c084fc', fill: '#9333ea' },
  app_auditor: { ring: '#34d399', fill: '#059669' },
};

export function OfficeMap({ agents, desks, onMoveAgent }: OfficeMapProps) {
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    agents[0]?.id ?? null
  );
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [movingId, setMovingId] = useState<string | null>(null);
  const [draggingAgentId, setDraggingAgentId] = useState<string | null>(null);
  const [dragPoint, setDragPoint] = useState<SvgPoint | null>(null);
  const [dragOffset, setDragOffset] = useState<SvgPoint>({ x: 0, y: 0 });
  
  // Pan & Zoom state
  const [viewport, setViewport] = useState({ scale: 1, x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { openChat } = useChatDock();

  const selectedAgent =
    agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? null;

  const layout = getDeskGridLayout(Math.max(desks.length, agents.length, 4));

  const getDeskGridOrigin = (idx: number) => {
    const col = idx % layout.cols;
    const row = Math.floor(idx / layout.cols);
    return {
      gx: layout.areaX + layout.padX + col * (layout.deskW + layout.gapX),
      gy: layout.areaY + layout.padY + row * (layout.deskH + layout.gapY),
    };
  };

  const getAgentIsoPosition = (agent: OfficeAgentItem, idx: number) => {
    if (agent.zone === 'desk') {
      const deskIdx = desks.findIndex((d) => d.agentId === agent.id);
      const targetIdx = deskIdx >= 0 ? deskIdx : idx;
      const desk = desks.find((item) => item.agentId === agent.id);
      const hasStoredPosition = desk &&
        desk.x >= layout.areaX + layout.padX &&
        desk.x <= layout.areaX + layout.areaW - layout.deskW - layout.padX &&
        desk.y >= layout.areaY + layout.padY &&
        desk.y <= layout.areaY + layout.areaH - layout.deskH - 10;
      const origin = hasStoredPosition && desk
        ? { gx: desk.x, gy: desk.y }
        : getDeskGridOrigin(targetIdx);
      const center = toIso(
        origin.gx + layout.deskW * 0.5,
        origin.gy + layout.deskH * 0.55
      );
      return { x: center.x, y: center.y - 10 };
    }
    if (agent.zone === 'boardroom') {
      const center = toIso(305 + (idx % 3) * 34, 96 + Math.floor(idx / 3) * 26);
      return { x: center.x, y: center.y - 10 };
    }
    if (agent.zone === 'cafeteria') {
      const center = toIso(82 + (idx % 3) * 44, 78 + Math.floor(idx / 3) * 26);
      return { x: center.x, y: center.y - 10 };
    }
    const center = toIso(305 + (idx % 3) * 42, 225 + Math.floor(idx / 3) * 32);
    return { x: center.x, y: center.y - 10 };
  };

  const handleSvgPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (draggingAgentId) {
      const pointer = getSvgPoint(event.clientX, event.clientY, event.currentTarget);
      setDragPoint({ x: pointer.x + dragOffset.x, y: pointer.y + dragOffset.y });
      return;
    }
    
    // Handle viewport panning
    if (isPanning && panStart) {
      const pointer = getSvgPoint(event.clientX, event.clientY, event.currentTarget);
      setViewport(prev => ({
        ...prev,
        x: prev.x + (pointer.x - panStart.x) / prev.scale,
        y: prev.y + (pointer.y - panStart.y) / prev.scale,
      }));
      setPanStart({ x: pointer.x, y: pointer.y });
    }
  };

  const handleSvgPointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    if (draggingAgentId) {
      const pointer = getSvgPoint(event.clientX, event.clientY, event.currentTarget);
      const point = { x: pointer.x + dragOffset.x, y: pointer.y + dragOffset.y };
      const zone = getDropZone(point);
      if (zone && onMoveAgent) {
        let position: { x: number; y: number } | undefined;
        if (zone === 'desk') {
          const gridPoint = fromIso(point);
          const minX = layout.areaX + layout.padX;
          const minY = layout.areaY + layout.padY;
          const maxX = layout.areaX + layout.areaW - layout.deskW - layout.padX;
          const maxY = layout.areaY + layout.areaH - layout.deskH - 10;
          position = {
            x: Math.max(minX, Math.min(maxX, Math.round(gridPoint.x - layout.deskW / 2))),
            y: Math.max(minY, Math.min(maxY, Math.round(gridPoint.y - layout.deskH / 2))),
          };
        }
        void onMoveAgent(draggingAgentId, zone, position);
      }
      setDraggingAgentId(null);
      setDragPoint(null);
      setDragOffset({ x: 0, y: 0 });
      return;
    }
    
    // End viewport panning
    setIsPanning(false);
    setPanStart(null);
  };

  const handleSvgPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    // Only start panning if clicking on empty space (not on an agent)
    // and not dragging an agent
    if (draggingAgentId) return;
    
    const target = event.target as SVGElement;
    // Check if click is on an agent (g element with cursor-grab)
    if (target.closest('g[cursor-grab], g[cursor-grabbing]')) return;
    
    const pointer = getSvgPoint(event.clientX, event.clientY, event.currentTarget);
    setIsPanning(true);
    setPanStart({ x: pointer.x, y: pointer.y });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const mouseX = ((event.clientX - rect.left) / rect.width) * 960;
    const mouseY = ((event.clientY - rect.top) / rect.height) * 510;
    
    // Convert mouse position to SVG coordinates (accounting for current transform)
    const svgMouseX = (mouseX - viewport.x) / viewport.scale;
    const svgMouseY = (mouseY - viewport.y) / viewport.scale;
    
    const zoomFactor = event.deltaY > 0 ? 0.9 : 1.1;
    const newScale = Math.max(0.3, Math.min(4, viewport.scale * zoomFactor));
    
    // Calculate new viewport position to zoom towards mouse cursor
    const newX = mouseX - svgMouseX * newScale;
    const newY = mouseY - svgMouseY * newScale;
    
    setViewport({ scale: newScale, x: newX, y: newY });
  };

  const handleDoubleClick = () => {
    // Reset zoom on double click
    setViewport({ scale: 1, x: 0, y: 0 });
  };

  const handleMove = async (targetZone: string) => {
    if (!selectedAgent || !onMoveAgent) return;
    setMovingId(selectedAgent.id);
    try {
      await onMoveAgent(selectedAgent.id, targetZone);
    } finally {
      setMovingId(null);
    }
  };

  // Reset viewport when agents/desks change significantly
  useEffect(() => {
    setViewport({ scale: 1, x: 0, y: 0 });
  }, [agents.length, desks.length]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <aside className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0d121d] p-4 lg:col-span-3">
        <div>
          <h2 className="text-sm font-bold text-white">المخطط الأيزومترك</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {desks.length} مكاتب مفعّلة · {agents.length} موظفين
          </p>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="text-[11px] font-semibold text-slate-400">
            تحديد منطقة
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'desk', label: 'المكاتب' },
              { id: 'boardroom', label: 'الاجتماعات' },
              { id: 'cafeteria', label: 'الكافيتريا' },
              { id: 'lazy_room', label: 'اللايزي روم' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setZoneFilter(item.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] transition ${
                  zoneFilter === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-800/80 pt-3">
          <div className="text-[11px] font-semibold text-slate-400">
            فريق العمل ({agents.length})
          </div>
          <div className="space-y-1.5">
            {agents.map((agent) => {
              const accent = AGENT_ACCENTS[agent.roleCode.toLowerCase()] ?? {
                ring: '#38bdf8',
                fill: '#0284c7',
              };
              const isActive = selectedAgent?.id === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-right text-xs transition ${
                    isActive
                      ? 'border-slate-500 bg-slate-800/90 text-white'
                      : 'border-slate-800/70 bg-slate-900/50 text-slate-300 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: accent.ring }}
                    />
                    <span className="font-bold">{agent.name}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {ZONE_LABELS[agent.zone] ?? agent.zone}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {selectedAgent && (
          <div className="space-y-2.5 rounded-xl border border-slate-700/80 bg-[#121927] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">{selectedAgent.name}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-amber-300">
                {selectedAgent.modelId}
              </span>
            </div>
            <p className="leading-relaxed text-[11px] text-slate-400">
              {selectedAgent.roleTitle}
            </p>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>الطاقة: {selectedAgent.energy}%</span>
              <span>المعنويات: {selectedAgent.morale}%</span>
            </div>

            {onMoveAgent && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={movingId === selectedAgent.id}
                  onClick={() => handleMove('desk')}
                  className="rounded-lg bg-slate-800 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  للمكتب
                </button>
                <button
                  type="button"
                  disabled={movingId === selectedAgent.id}
                  onClick={() => handleMove('boardroom')}
                  className="rounded-lg bg-blue-600/25 px-2 py-1.5 text-[11px] text-blue-200 hover:bg-blue-600/35"
                >
                  الاجتماعات
                </button>
                <button
                  type="button"
                  disabled={movingId === selectedAgent.id}
                  onClick={() => handleMove('cafeteria')}
                  className="rounded-lg bg-amber-500/20 px-2 py-1.5 text-[11px] text-amber-200 hover:bg-amber-500/30"
                >
                  الكافيتريا
                </button>
                <button
                  type="button"
                  disabled={movingId === selectedAgent.id}
                  onClick={() => handleMove('lazy_room')}
                  className="rounded-lg bg-emerald-500/20 px-2 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-500/30"
                >
                  اللايزي روم
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <Link
                href={`/agent/${selectedAgent.id}`}
                className="block w-full rounded-lg bg-white py-1.5 text-center text-[11px] font-bold text-slate-950 hover:bg-slate-200"
              >
                مساحة الموظف
              </Link>
              <button
                type="button"
                onClick={() => openChat(selectedAgent.id)}
                className="rounded-lg bg-brand-primary px-2 py-1.5 text-center text-[11px] font-bold text-bg-primary hover:bg-brand-primary/80"
              >
                💬 مراسلة
              </button>
            </div>
          </div>
        )}
      </aside>

      <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-[#070a12] p-3 shadow-2xl lg:col-span-9">
        <svg
          ref={svgRef}
          viewBox="0 0 960 510"
          className="h-auto w-full rounded-xl bg-[#070a12]"
          role="img"
          aria-label="المكتب الأيزومترك التفاعلي — اسحب الموظف إلى المنطقة المطلوبة، استخدم العجلة للتكبير، اسحب الفراغ للتحريك"
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerDown={handleSvgPointerDown}
          onPointerCancel={() => { setDraggingAgentId(null); setDragPoint(null); setDragOffset({ x: 0, y: 0 }); setIsPanning(false); setPanStart(null); }}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          style={{ 
            touchAction: 'none', 
            cursor: isPanning ? 'grabbing' : 'grab',
            transformOrigin: '0 0',
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`
          }}
        >
          <defs>
            <linearGradient id="floorBase" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1b2232" />
              <stop offset="100%" stopColor="#111622" />
            </linearGradient>
          </defs>

          <polygon
            points={isoPolygon(20, 20, 430, 390)}
            fill="url(#floorBase)"
            stroke="#334155"
            strokeWidth="2"
          />

          {/* الكافيتريا */}
          <polygon
            points={isoPolygon(28, 28, 185, 96)}
            fill="#242938"
            fillOpacity={zoneFilter === 'all' || zoneFilter === 'cafeteria' ? 0.95 : 0.35}
            stroke="#fbbf24"
            strokeOpacity="0.45"
            strokeWidth="1.4"
          />

          {/* طاولة الاجتماعات */}
          <polygon
            points={isoPolygon(224, 28, 218, 102)}
            fill="#192841"
            fillOpacity={zoneFilter === 'all' || zoneFilter === 'boardroom' ? 0.95 : 0.35}
            stroke="#60a5fa"
            strokeWidth="1.8"
          />
          <polygon
            points={isoPolygon(262, 62, 135, 34)}
            fill="#334155"
            stroke="#94a3b8"
            strokeWidth="1.2"
          />

          {/* منطقة المكاتب */}
          <polygon
            points={isoPolygon(
              layout.areaX,
              layout.areaY,
              layout.areaW,
              layout.areaH
            )}
            fill="#182030"
            fillOpacity={zoneFilter === 'all' || zoneFilter === 'desk' ? 0.95 : 0.35}
            stroke="#475569"
            strokeWidth="1.4"
          />

          {/* اللايزي روم */}
          <polygon
            points={isoPolygon(274, 142, 168, 160)}
            fill="#142924"
            fillOpacity={zoneFilter === 'all' || zoneFilter === 'lazy_room' ? 0.95 : 0.35}
            stroke="#34d399"
            strokeOpacity="0.5"
            strokeWidth="1.5"
          />
          <polygon
            points={isoPolygon(305, 245, 105, 34)}
            fill="#065f46"
            fillOpacity="0.65"
            stroke="#34d399"
            strokeWidth="1.2"
          />

          {/* المكاتب الديناميكية داخل حدود منطقة المكاتب */}
          {desks.map((desk, idx) => {
            const hasStoredPosition = desk.x >= layout.areaX + layout.padX &&
              desk.x <= layout.areaX + layout.areaW - layout.deskW - layout.padX &&
              desk.y >= layout.areaY + layout.padY &&
              desk.y <= layout.areaY + layout.areaH - layout.deskH - 10;
            const origin = hasStoredPosition ? { gx: desk.x, gy: desk.y } : getDeskGridOrigin(idx);
            const deskPoly = isoPolygon(
              origin.gx,
              origin.gy,
              layout.deskW,
              layout.deskH
            );
            const monitorPos = toIso(
              origin.gx + layout.deskW * 0.5,
              origin.gy + 6
            );

            return (
              <g key={desk.id}>
                <polygon
                  points={deskPoly}
                  fill="#27354d"
                  stroke="#64748b"
                  strokeWidth="1.2"
                />
                <rect
                  x={monitorPos.x - 8}
                  y={monitorPos.y - 9}
                  width="16"
                  height="9"
                  rx="2"
                  fill="#0f172a"
                  stroke="#93c5fd"
                  strokeWidth="1"
                />
              </g>
            );
          })}

          {/* تسميات المناطق في أطراف هادئة */}
          {(() => {
            const cafLabel = toIso(65, 38);
            const brLabel = toIso(395, 38);
            const dkLabel = toIso(75, 146);
            const lzLabel = toIso(395, 152);
            return (
              <>
                <text
                  x={cafLabel.x}
                  y={cafLabel.y}
                  textAnchor="middle"
                  fill="#fde68a"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  الكافيتريا
                </text>
                <text
                  x={brLabel.x}
                  y={brLabel.y}
                  textAnchor="middle"
                  fill="#bfdbfe"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  الاجتماعات
                </text>
                <text
                  x={dkLabel.x}
                  y={dkLabel.y}
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="11"
                  fontWeight="700"
                >
                  المكاتب ({desks.length})
                </text>
                <text
                  x={lzLabel.x}
                  y={lzLabel.y}
                  textAnchor="middle"
                  fill="#a7f3d0"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  اللايزي روم
                </text>
              </>
            );
          })()}

          {/* شخصيات الموظفين */}
          {agents.map((agent, idx) => {
            const visible = zoneFilter === 'all' || agent.zone === zoneFilter;
            if (!visible) return null;

            const zoneIndex = agents
              .filter((candidate) => candidate.zone === agent.zone)
              .findIndex((candidate) => candidate.id === agent.id);
            const pos = getAgentIsoPosition(agent, zoneIndex >= 0 ? zoneIndex : idx);
            const accent = AGENT_ACCENTS[agent.roleCode] ?? {
              ring: '#38bdf8',
              fill: '#0284c7',
            };
            const isSelected = selectedAgent?.id === agent.id;

            return (
              <g
                key={agent.id}
                transform={`translate(${draggingAgentId === agent.id && dragPoint ? dragPoint.x : pos.x}, ${draggingAgentId === agent.id && dragPoint ? dragPoint.y : pos.y})`}
                onClick={() => setSelectedAgentId(agent.id)}
                onPointerDown={(event) => {
                  setSelectedAgentId(agent.id);
                  if (!onMoveAgent) return;
                  event.preventDefault();
                  event.stopPropagation();
                  setDraggingAgentId(agent.id);
                  const svg = event.currentTarget.ownerSVGElement;
                  if (svg) {
                    const pointer = getSvgPoint(event.clientX, event.clientY, svg);
                    setDragOffset({ x: pos.x - pointer.x, y: pos.y - pointer.y });
                    setDragPoint(pos);
                  }
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                className={onMoveAgent ? (draggingAgentId === agent.id ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'}
                style={{
                  transition: draggingAgentId === agent.id ? 'none' : 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                  touchAction: 'none',
                }}
              >
                {isSelected && (
                  <circle
                    r="20"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                )}
                <circle
                  r="14"
                  fill={accent.fill}
                  fillOpacity="0.32"
                  stroke={accent.ring}
                  strokeWidth="2.2"
                />
                <circle r="5.5" fill={accent.ring} />
                <text
                  y="24"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  {agent.name}
                </text>
              </g>
            );
          })}
        </svg>
        
        {/* Zoom indicator */}
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/50 text-xs text-slate-300">
          <span>Zoom: {Math.round(viewport.scale * 100)}%</span>
          <button
            onClick={() => setViewport({ scale: 1, x: 0, y: 0 })}
            className="px-2 py-0.5 rounded text-[10px] bg-slate-700 hover:bg-slate-600 text-white"
            title="إعادة تعيين التكبير"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}