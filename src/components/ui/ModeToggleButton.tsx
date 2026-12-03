"use client";

import { useState, useEffect } from "react";
import { Button } from "./Button";

interface ModeToggleButtonProps {
  isDark: boolean;
  onToggle: () => void;
  label: string;
}

export function ModeToggleButton({
  isDark,
  onToggle,
  label,
}: ModeToggleButtonProps) {
  const buttonClass = `btn-sm ${isDark ? 'btn-dark' : 'btn-light'}`;
  
  return (
    <Button className={buttonClass} onClick={onToggle}>
      <span className="flex items-center gap-1">
        {isDark ? (
          <>
            <span className="glow-cyan">🌙</span>
            <span>{label}</span>
          </>
        ) : (
          <>
            <span className="glow-amber">☀️</span>
            <span>{label}</span>
          </>
        )}
      </span>
    </Button>
  );
}