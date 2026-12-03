"use client";

import { useState, useEffect } from "react";
import { Button } from "./Button";

export function ModeToggle() {
  const [isDark, setIsDark] = useState(true);

  // Keep this legacy toggle aligned with the active application theme contract.
  useEffect(() => {
    const savedTheme = window.localStorage.getItem("myteam_theme");
    const initialTheme = savedTheme === "light" ? "light" : "dark";
    const nextIsDark = initialTheme === "dark";

    setIsDark(nextIsDark);
    document.documentElement.dataset.theme = initialTheme;
    document.documentElement.classList.toggle("dark", nextIsDark);
  }, []);

  const toggleMode = () => {
    const nextTheme = isDark ? "light" : "dark";
    const nextIsDark = nextTheme === "dark";

    setIsDark(nextIsDark);
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.classList.toggle("dark", nextIsDark);
    window.localStorage.setItem("myteam_theme", nextTheme);
  };

  return (
    <Button
      className={`btn-sm ${isDark ? "btn-dark" : "btn-light"}`}
      onClick={toggleMode}
    >
      <span className="flex items-center gap-1">
        {isDark ? (
          <>
            <span className="glow-cyan">🌙</span>
            <span>{"Dark Mode"}</span>
          </>
        ) : (
          <>
            <span className="glow-amber">☀️</span>
            <span>{"Light Mode"}</span>
          </>
        )}
      </span>
    </Button>
  );
}
