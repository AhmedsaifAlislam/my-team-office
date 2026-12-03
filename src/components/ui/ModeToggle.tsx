"use client";

import { useState, useEffect } from "react";
import { Button } from "./Button";

export function ModeToggle() {
  const [isDark, setIsDark] = useState(true);

  // Check for system preference
  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setIsDark(prefersDark);
  }, []);

  const toggleMode = () => {
    setIsDark(!isDark);
    localStorage.setItem('mode', isDark ? 'light' : 'dark');
  };

  return (
    <Button 
      className={`btn-sm ${isDark ? 'btn-dark' : 'btn-light'}`}
      onClick={toggleMode}
    >
      <span className="flex items-center gap-1">
        {isDark ? (
          <>
            <span className="glow-cyan">🌙</span>
            <span>{'Dark Mode'}</span>
          </>
        ) : (
          <>
            <span className="glow-amber">☀️</span>
            <span>{'Light Mode'}</span>
          </>
        )}
      </span>
    </Button>
  );
}