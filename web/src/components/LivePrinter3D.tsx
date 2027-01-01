'use client';

import React from 'react';
import { CheckCircle2, Sparkles, Printer } from 'lucide-react';

interface LivePrinter3DProps {
  orderNo?: string;
  label?: string;
  status?: 'printing' | 'printed' | 'idle';
  compact?: boolean;
}

/**
 * Premium Multi-Face 3D Isometric Printer Visualization
 * Features real 3D chassis depth (top lid, shaded side, angled LCD control panel),
 * glowing volumetric laser bar, sliding input/output A4 paper feed, and floor shadow.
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
      className={`relative overflow-hidden rounded-3xl border shadow-xl transition-all duration-500 ${
        isPrinting
          ? 'border-blue-400/40 bg-[radial-gradient(ellipse_at_top,_#1e3a8a_0%,_#0f172a_55%,_#020617_100%)] text-white'
          : isDone
          ? 'border-emerald-400/50 bg-[radial-gradient(ellipse_at_top,_#065f46_0%,_#064e3b_60%,_#022c22_100%)] text-white'
          : 'border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 text-white'
      } ${compact ? 'p-4' : 'p-6'}`}
    >
      {/* Ambient glow orb */}
      <div
        className={`pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full blur-3xl ${
          isPrinting
            ? 'bg-orange-500/30 animate-pulse'
            : isDone
            ? 'bg-emerald-400/30'
            : 'bg-blue-500/20'
        }`}
      />

      <div className="relative flex flex-wrap items-center gap-6">
        {/* True Multi-Face CSS 3D Printer Rig */}
        <div
          className={`relative shrink-0 ${compact ? 'h-32 w-40' : 'h-40 w-52'}`}
          style={{ perspective: '900px' }}
        >
          {/* Floating ground shadow */}
          <div className="absolute bottom-1 left-1/2 h-5 w-36 -translate-x-1/2 rounded-full bg-black/55 blur-md" />

          {/* Tilted 3D Chassis Wrapper */}
          <div
            className={`relative mx-auto w-36 ${compact ? 'mt-4 scale-90' : 'mt-5 scale-100'} ${
              isPrinting ? 'animate-printer-idle-bob' : ''
            }`}
            style={{
              transformStyle: 'preserve-3d',
              transform: 'rotateX(16deg) rotateY(-22deg)',
            }}
          >
            {/* Input Paper Feeder Tray (Rear Top) */}
            <div
              className="mx-auto h-10 w-20 rounded-t-md border border-slate-500/60 bg-gradient-to-b from-slate-700 to-slate-800 p-1 shadow-lg"
              style={{ transform: 'translateZ(-18px) rotateX(-18deg)' }}
            >
              <div
                className={`mx-auto h-full w-16 rounded-t-sm bg-white p-1 shadow-inner ${
                  isPrinting ? 'animate-input-sheet' : ''
                }`}
              >
                <div className="h-0.5 w-10 rounded bg-slate-300" />
                <div className="mt-1 h-0.5 w-full rounded bg-slate-200" />
                <div className="mt-1 h-0.5 w-8 rounded bg-slate-200" />
              </div>
            </div>

            {/* Top Deck Face */}
            <div
              className="relative -mt-2 h-8 w-full rounded-t-xl border border-white/25 bg-gradient-to-br from-slate-200 via-slate-300 to-slate-400 shadow-inner"
              style={{ transform: 'rotateX(52deg) translateY(8px)' }}
            >
              {/* Scanner Lid Accent */}
              <div className="mx-auto mt-1.5 h-3.5 w-24 rounded-md border border-slate-400/50 bg-gradient-to-r from-slate-100 to-slate-300" />
              <div className="mx-auto mt-1 h-0.5 w-12 rounded-full bg-orange-500/80" />
            </div>

            {/* Front Body Face */}
            <div className="relative z-10 h-16 w-full rounded-xl border border-white/20 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-950 p-2.5 shadow-[0_14px_28px_rgba(0,0,0,0.6)]">
              {/* Right 3D Shaded Side Panel */}
              <div
                className="pointer-events-none absolute -right-4 top-1 bottom-1 w-4 rounded-r-lg border-r border-t border-white/10 bg-gradient-to-b from-slate-900 to-black"
                style={{ transform: 'skewY(-24deg)' }}
              />

              {/* Top Control Bar + Live Mini LCD */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      isPrinting
                        ? 'bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse'
                        : isDone
                        ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span className="h-2 w-2 rounded-full bg-orange-400" />
                </div>

                {/* Glowing LCD Screen */}
                <div className="flex items-center gap-1 rounded border border-cyan-400/40 bg-slate-950 px-2 py-0.5 font-mono text-[8px] font-bold text-cyan-300 shadow-[inset_0_0_8px_rgba(34,211,238,0.25)]">
                  <span>{isPrinting ? '● RUN' : isDone ? '✓ OK' : 'RDY'}</span>
                  <span className="text-orange-300">{orderNo}</span>
                </div>
              </div>

              {/* Recessed Laser Print Bay */}
              <div className="relative mt-2.5 h-3.5 overflow-hidden rounded-full border border-white/10 bg-black shadow-inner">
                {isPrinting && (
                  <div className="absolute inset-0 bg-gradient-to-r from-orange-500/20 via-cyan-400/25 to-emerald-400/20" />
                )}
                <div
                  className={`absolute top-0.5 h-2.5 w-7 rounded-full ${
                    isPrinting
                      ? 'bg-gradient-to-r from-orange-400 via-white to-cyan-300 shadow-[0_0_14px_#22d3ee] animate-carriage-sweep'
                      : isDone
                      ? 'left-2 bg-emerald-500/80'
                      : 'left-2 bg-slate-600'
                  }`}
                />
              </div>

              {/* Paper Output Slot */}
              <div className="mx-1 mt-1.5 h-1.5 rounded-full bg-black/90 ring-1 ring-white/10" />
            </div>

            {/* Output Catch Tray + Sliding Printed A4 Page */}
            <div className="relative z-20 mx-auto -mt-2 h-16 w-24 overflow-hidden">
              <div
                className={`mx-auto w-20 rounded-b-md border border-slate-300 bg-white p-2 shadow-[0_10px_20px_rgba(0,0,0,0.45)] ${
                  isPrinting
                    ? 'animate-paper-feed-3d'
                    : isDone
                    ? 'translate-y-0 opacity-100'
                    : '-translate-y-12 opacity-40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="h-1.5 w-9 rounded bg-slate-900" />
                  <div className="h-2 w-2 rounded-full bg-emerald-500" />
                </div>
                <div className="mt-1.5 h-0.5 w-full rounded bg-slate-300" />
                <div className="mt-1 h-0.5 w-12 rounded bg-slate-300" />
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <div className="h-3.5 rounded-sm bg-gradient-to-br from-orange-300 to-orange-400" />
                  <div className="h-3.5 rounded-sm bg-gradient-to-br from-blue-300 to-indigo-400" />
                </div>
                <div className="mt-1.5 h-1 w-10 rounded bg-emerald-500" />
              </div>
            </div>
          </div>
        </div>

        {/* Status Copy + Telemetry */}
        <div className="min-w-[180px] flex-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-orange-300">
            {isDone ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : isPrinting ? (
              <Sparkles className="h-3.5 w-3.5 text-cyan-300 animate-pulse" />
            ) : (
              <Printer className="h-3.5 w-3.5 text-slate-300" />
            )}
            <span>
              {isPrinting ? '3D Live Print Engine' : isDone ? 'Sheet Delivered!' : 'Printer Ready'}
            </span>
          </div>

          <p className="mt-2 text-base font-extrabold text-white">{label}</p>

          <p className="mt-1 font-mono text-[11px] text-slate-300">
            {isPrinting
              ? `JOB ${orderNo} · Laser pass active · Duplex/Fit ready`
              : isDone
              ? `JOB ${orderNo} · Completed & temp buffer wiped`
              : 'Waiting for incoming print job…'}
          </p>

          {isPrinting && (
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10 p-0.5">
              <div className="h-full w-2/3 animate-progress-slide rounded-full bg-gradient-to-r from-orange-400 via-cyan-300 to-emerald-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
