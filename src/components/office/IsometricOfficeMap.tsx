"use client";

import React from "react";

export type ZoneKey = "desks" | "meeting" | "cafeteria" | "lounge" | "desk" | "boardroom" | "lazy_room";

export interface MapAgent {
  id: string;
  name: string;
  role?: string;
  currentZone?: ZoneKey | string;
  status?: string;
  color?: string;
}

// إحداثيات مركز كل منطقة على لوحة SVG الأيزومترية (viewBox: 0 0 800 460)
const ZONE_CENTERS: Record<string, { x: number; y: number }> = {
  desks: { x: 270, y: 210 },
  desk: { x: 270, y: 210 },
  meeting: { x: 540, y: 230 },
  boardroom: { x: 540, y: 230 },
  cafeteria: { x: 390, y: 120 },
  lounge: { x: 430, y: 345 },
  lazy_room: { x: 430, y: 345 },
};

// إزاحات لتفادي تراكب الأفاتارات إذا اجتمع أكثر من موظف في نفس المنطقة
const SLOT_OFFSETS = [
  { dx: -36, dy: -10 },
  { dx: 36, dy: -10 },
  { dx: -36, dy: 24 },
  { dx: 36, dy: 24 },
];

export function IsometricOfficeMap({
  agents,
  onSelectAgent,
}: {
  agents: MapAgent[];
  onSelectAgent?: (agent: MapAgent) => void;
}) {
  // استبعاد أي حساب مالك بالخطأ
  const staff = agents.filter(
    (a) => a.id !== "saif-user" && a.role?.toLowerCase() !== "owner"
  );

  const perZoneCounter: Record<string, number> = {};

  return (
    <div className="w-full rounded-xl border border-slate-800 bg-slate-950/70 p-2 overflow-hidden">
      <svg viewBox="0 0 800 460" className="w-full h-auto select-none">
        {/* منطقة الكافيتريا */}
        <polygon
          points="390,55 510,120 390,185 270,120"
          fill="rgba(234, 179, 8, 0.08)"
          stroke="#eab308"
          strokeWidth="1.5"
        />
        <text x="390" y="92" textAnchor="middle" fill="#facc15" fontSize="13" fontWeight="700">
          الكافيتريا
        </text>

        {/* منطقة المكاتب */}
        <polygon
          points="270,135 410,210 270,285 130,210"
          fill="rgba(56, 189, 248, 0.08)"
          stroke="#38bdf8"
          strokeWidth="1.5"
        />
        <text x="270" y="172" textAnchor="middle" fill="#7dd3fc" fontSize="13" fontWeight="700">
          المكاتب
        </text>

        {/* غرفة الاجتماعات */}
        <polygon
          points="540,155 680,230 540,305 400,230"
          fill="rgba(59, 130, 246, 0.10)"
          stroke="#60a5fa"
          strokeWidth="1.5"
        />
        <text x="540" y="192" textAnchor="middle" fill="#93c5fd" fontSize="13" fontWeight="700">
          الاجتماعات
        </text>

        {/* اللايزي روم */}
        <polygon
          points="430,275 560,345 430,415 300,345"
          fill="rgba(16, 185, 129, 0.10)"
          stroke="#34d399"
          strokeWidth="1.5"
        />
        <text x="430" y="312" textAnchor="middle" fill="#6ee7b7" fontSize="13" fontWeight="700">
          اللايزي روم
        </text>

        {/* أفاتارات الموظفين المتحركة حسب currentZone */}
        {staff.map((agent) => {
          const zone = agent.currentZone && agent.currentZone in ZONE_CENTERS ? agent.currentZone : "desks";
          const slot = perZoneCounter[zone] ?? 0;
          perZoneCounter[zone] = slot + 1;

          const center = ZONE_CENTERS[zone] || ZONE_CENTERS["desks"];
          const offset = SLOT_OFFSETS[slot % SLOT_OFFSETS.length];
          const tx = center.x + offset.dx;
          const ty = center.y + offset.dy;
          const fill = agent.color || "#22d3ee";

          return (
            <g
              key={agent.id}
              onClick={() => onSelectAgent?.(agent)}
              style={{
                transform: `translate(${tx}px, ${ty}px)`,
                transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)",
                cursor: "pointer",
              }}
            >
              <circle r="16" fill={fill} fillOpacity="0.22" stroke={fill} strokeWidth="2.5" />
              <circle r="7" fill={fill} />
              <text
                y="28"
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="12"
                fontWeight="700"
              >
                {agent.name}
              </text>
              {agent.status && (
                <text y="41" textAnchor="middle" fill="#94a3b8" fontSize="10">
                  {agent.status}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
