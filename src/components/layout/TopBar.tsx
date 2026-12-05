'use client';

import Link from 'next/link';
import { ThemeToggle } from './ThemeToggle';

export function TopBar({ onMenuClick }: { onMenuClick?: () => void }) {
  return (
    <header className="w-full h-[48px] border-b border-border-primary bg-bg-secondary px-4 flex items-center justify-between min-w-0">
      <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0 min-w-0">
        <button type="button" onClick={onMenuClick} className="sm:hidden w-9 h-9 rounded-lg border border-border-primary text-fg-secondary hover:bg-bg-tertiary" aria-label="فتح القائمة الرئيسية" aria-haspopup="dialog">☰</button>
        <Link href="/" className="flex items-center gap-2 group flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-brand-primary flex items-center justify-center text-bg-primary font-bold shadow-glow-primary group-hover:scale-105 transition-transform flex-shrink-0">
            MT
          </div>
          <span className="font-bold text-lg tracking-tight text-fg-primary hidden sm:inline">
            MY <span className="text-brand-primary">TEAM</span>
          </span>
        </Link>
        
        <div className="h-4 w-px bg-border-primary mx-1 hidden md:block" />
        
        <nav className="flex items-center gap-1 text-sm text-fg-tertiary flex-shrink-0 hidden md:flex">
          <span className="hover:text-fg-primary cursor-default whitespace-nowrap">غرفة العمليات</span>
        </nav>
      </div>

      <div className="flex items-center gap-3 flex-shrink-0 min-w-0 ml-auto">
        {/* Connection Status */}
        <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-bg-primary border border-border-primary">
          <div className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          <span className="text-xs font-medium text-fg-secondary whitespace-nowrap">نظام السلطان: متصل</span>
        </div>
        
        {/* Notifications */}
        <button className="relative w-9 h-9 rounded-full border border-border-primary flex items-center justify-center hover:bg-bg-tertiary transition-colors text-fg-secondary" aria-label="الإشعارات">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
          </svg>
          <span className="absolute top-1 right-1 w-2 h-2 bg-error rounded-full" />
        </button>

        {/* Theme Toggle */}
        <ThemeToggle />

        {/* Owner Profile */}
        <div className="flex items-center gap-2 pl-2 border-l border-border-primary hidden sm:flex">
          <div className="text-right">
            <p className="text-xs font-bold text-fg-primary leading-none">سيف السلطان</p>
            <p className="text-[10px] text-fg-tertiary">المالك</p>
          </div>
          <div className="w-8 h-8 rounded-full border border-brand-secondary bg-bg-tertiary flex items-center justify-center text-xs font-bold text-brand-secondary flex-shrink-0">
            SS
          </div>
        </div>
      </div>
    </header>
  );
}
