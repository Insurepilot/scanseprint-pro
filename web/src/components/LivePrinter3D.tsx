'use client';

import React from 'react';
import { Sparkles, CheckCircle2 } from 'lucide-react';

interface LivePrinter3DProps {
  orderNo?: string;
  label?: string;
  status?: 'printing' | 'printed' | 'idle';
  compact?: boolean;
}

/**
 * Catchy 3D isometric animated printer component (pure CSS 3D transforms — zero heavy WebGL!).
 * Shows glowing print LED, sweeping carriage, and an A4 sheet physically feeding out of the tray.
 */
export default function LivePrinter3D({
  orderNo = 'LIVE',
  label = 'Printing document…',
  status = 'printing',
  compact = false,
}: LivePrinter3DProps) {
  const isPrinting = status === 'printing';
  const isDone = status === 'printed';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border ${
        isPrinting
          ? 'border-blue-300 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white'
          : isDone
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : 'border-slate-200 bg-slate-50 text-slate-700'
      } ${compact ? 'p-3' : 'p-5'}`}
    >
      <div className="flex flex-wrap items-center gap-4">
        {/* 3D Isometric Printer Stage */}
        <div
          className={`relative shrink-0 ${compact ? 'h-20 w-24' : 'h-28 w-36'}`}
          style={{ perspective: '650px' }}
        >
          {/* Floating Paper Input Stack */}
          <div
            className="absolute left-1/2 top-0 h-8 w-14 -translate-x-1/2 rounded-t-sm border border-slate-200 bg-white shadow-sm"
            style={{ transform: 'translateX(-50%) rotateX(28deg)' }}
          >
            <div className="mx-2 mt-1.5 h-0.5 rounded bg-slate-200" />
            <div className="mx-2 mt-1 h-0.5 w-7 rounded bg-slate-200" />
          </div>

          {/* 3D Printer Top Body */}
          <div
            className="relative z-10 mx-auto mt-4 h-12 w-full rounded-xl border border-white/20 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900 shadow-2xl"
            style={{ transform: 'rotateX(16deg)' }}
          >
            {/* Glowing Status Strip */}
            <div className="flex items-center justify-between px-3 pt-2">
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isPrinting
                      ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                      : isDone
                      ? 'bg-emerald-500'
                      : 'bg-amber-400'
                  }`}
                />
                <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
              </div>
              <span className="font-mono text-[8px] font-bold tracking-widest text-slate-300">
                {orderNo}
              </span>
            </div>

            {/* Moving Print Carriage Head inside Slot */}
            <div className="relative mx-2 mt-2 h-2 overflow-hidden rounded-full bg-slate-950/90">
              <div
                className={`absolute top-0 h-full w-6 rounded-full ${
                  isPrinting
                    ? 'bg-gradient-to-r from-orange-400 via-emerald-300 to-blue-400 animate-carriage-sweep shadow-[0_0_10px_#38bdf8]'
                    : 'left-1 bg-slate-600'
                }`}
              />
            </div>

            {/* Paper Exit Slot */}
            <div className="mx-3 mt-1.5 h-1 rounded-full bg-black/70" />
          </div>

          {/* Animated Sliding Printed A4 Output Sheet */}
          <div className="relative z-20 mx-auto -mt-1.5 h-12 w-16 overflow-hidden">
            <div
              className={`mx-auto w-14 rounded-b-sm border border-slate-200 bg-white p-1.5 shadow-lg ${
                isPrinting ? 'animate-paper-feed' : isDone ? 'translate-y-0' : '-translate-y-6 opacity-40'
              }`}
            >
              <div className="h-1 w-9 rounded bg-slate-800" />
              <div className="mt-1 h-0.5 w-full rounded bg-slate-300" />
              <div className="mt-0.5 h-0.5 w-10 rounded bg-slate-300" />
              <div className="mt-1 flex gap-1">
                <div className="h-3 w-5 rounded-sm bg-orange-200" />
                <div className="h-3 w-5 rounded-sm bg-blue-200" />
              </div>
              <div className="mt-1 h-0.5 w-8 rounded bg-emerald-400" />
            </div>
          </div>
        </div>

        {/* Status Copy */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider">
            {isDone ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Sparkles className="h-4 w-4 text-orange-400 animate-pulse" />
            )}
            <span>
              {isPrinting ? 'Live Printing Active' : isDone ? 'Print Completed!' : 'Printer Standby'}
            </span>
          </div>
          <p className={`mt-1 text-sm font-bold ${isPrinting ? 'text-white' : 'text-slate-900'}`}>
            {label}
          </p>
          {isPrinting && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full w-2/3 animate-progress-slide rounded-full bg-gradient-to-r from-orange-400 via-emerald-400 to-blue-400" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
