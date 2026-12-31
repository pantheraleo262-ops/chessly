"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { ArrowRight, Heart, Plus, Search, X } from "lucide-react";

/** Reel 1 #1: Arrow Relay */
export const ArrowRelay: React.FC<{ className?: string }> = ({
  className = "w-3.5 h-3.5",
}) => (
  <span className="arrow-relay-wrap" aria-hidden="true">
    <ArrowRight className={`arrow-relay-primary ${className}`} />
    <ArrowRight className={`arrow-relay-secondary ${className}`} />
  </span>
);

/** Reel 1 #2: Letter Roll */
export const LetterRoll: React.FC<{ text: string; className?: string }> = ({
  text,
  className = "",
}) => (
  <span className={`letter-roll ${className}`} aria-label={text}>
    {text.split("").map((ch, idx) => (
      <span
        key={`${idx}-${ch}`}
        data-char={ch === " " ? "\u00A0" : ch}
        style={{ "--char-idx": idx } as React.CSSProperties}
        className="letter-roll-char"
      >
        {ch === " " ? "\u00A0" : ch}
      </span>
    ))}
  </span>
);

/** Reel 1 #9: Plus to Cross morph */
export const PlusCrossIcon: React.FC<{
  active: boolean;
  className?: string;
}> = ({ active, className = "w-4 h-4" }) => (
  <Plus
    aria-hidden="true"
    className={`${className} transition-transform duration-200 ease-out ${
      active ? "rotate-45" : "rotate-0"
    }`}
  />
);

/** Reel 3 #1: Pulse & SVG Stroke Draw Checkmark */
export const DrawCheckIcon: React.FC<{ className?: string }> = ({
  className = "w-3.5 h-3.5",
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M5 13l4 4L19 7" className="animate-check-draw" />
  </svg>
);

/** Reel 3 #3: Crossfade Icons with Blur */
export const BlurIconSwap: React.FC<{
  swapped: boolean;
  iconA: React.ReactNode;
  iconB: React.ReactNode;
  sizeClass?: string;
}> = ({ swapped, iconA, iconB, sizeClass = "w-3.5 h-3.5" }) => (
  <span className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass}`}>
    <span
      className={`absolute inset-0 inline-flex items-center justify-center transition-[transform,opacity,filter] duration-200 ${
        swapped
          ? "opacity-0 scale-75 blur-[3px]"
          : "opacity-100 scale-100 blur-0"
      }`}
    >
      {iconA}
    </span>
    <span
      className={`absolute inset-0 inline-flex items-center justify-center transition-[transform,opacity,filter] duration-200 ${
        swapped
          ? "opacity-100 scale-100 blur-0"
          : "opacity-0 scale-75 blur-[3px]"
      }`}
    >
      {iconB}
    </span>
  </span>
);

/** Reel 2 #3: Magnetic Button (button leans slightly, inner label leans further) */
export const MagneticButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    strength?: number;
  }
> = ({ children, className = "", strength = 5, onPointerMove, onPointerLeave, ...props }) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(e);
    if (e.pointerType !== "mouse" || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    const relY = (e.clientY - rect.top) / rect.height - 0.5;
    btnRef.current.style.transform = `translate3d(${(relX * strength).toFixed(2)}px, ${(relY * strength).toFixed(2)}px, 0)`;
    if (labelRef.current) {
      labelRef.current.style.transform = `translate3d(${(relX * strength * 0.5).toFixed(2)}px, ${(relY * strength * 0.5).toFixed(2)}px, 0)`;
    }
  };

  const handleLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(e);
    if (btnRef.current) btnRef.current.style.transform = "translate3d(0, 0, 0)";
    if (labelRef.current) labelRef.current.style.transform = "translate3d(0, 0, 0)";
  };

  return (
    <button
      ref={btnRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`group transition-transform duration-200 ease-out active:scale-95 ${className}`}
      {...props}
    >
      <span
        ref={labelRef}
        className="inline-flex items-center justify-center gap-1.5 transition-transform duration-200 ease-out"
      >
        {children}
      </span>
    </button>
  );
};

/** Reel 1 #5: Lift and Tilt Card */
export const LiftTiltCard: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = "",
  onPointerMove,
  onPointerLeave,
  ...props
}) => {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e);
    if (e.pointerType !== "mouse" || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const rotateY = px * 4.5;
    const rotateX = -py * 4.5;
    cardRef.current.style.transform = `perspective(900px) translateY(-2.5px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
  };

  const handleLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e);
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(900px) translateY(0px) rotateX(0deg) rotateY(0deg)";
    }
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`transition-transform duration-200 ease-out will-change-transform ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

/** Reel 2 #1: Toggle Squash */
export const SquashToggle: React.FC<{
  checked: boolean;
  onChange: () => void;
  label?: string;
  activeColorClass?: string;
  inactiveColorClass?: string;
  ariaLabel?: string;
}> = ({
  checked,
  onChange,
  label,
  activeColorClass = "bg-slate-900",
  inactiveColorClass = "bg-slate-300",
  ariaLabel,
}) => {
  const [stretching, setStretching] = useState(false);

  const handleClick = () => {
    setStretching(true);
    onChange();
    window.setTimeout(() => setStretching(false), 180);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel || label || "Toggle switch"}
      onClick={handleClick}
      className="inline-flex items-center gap-2 cursor-pointer select-none group"
    >
      <span
        className={`relative inline-flex items-center w-10 h-6 rounded-full p-0.5 transition-colors duration-200 ${
          checked ? activeColorClass : inactiveColorClass
        }`}
      >
        <span
          className={`h-5 rounded-full bg-white shadow-sm transition-[width,transform] duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            stretching ? "w-6" : "w-5"
          } ${checked ? (stretching ? "translate-x-3" : "translate-x-4") : "translate-x-0"}`}
        />
      </span>
      {label && <span className="text-xs font-semibold text-slate-900">{label}</span>}
    </button>
  );
};

/** Reel 2 #2: Hold to Confirm (drains back if released early) */
export const HoldToConfirmButton: React.FC<{
  onConfirm: () => void;
  disabled?: boolean;
  holdMs?: number;
  idleLabel: string;
  holdingLabel?: string;
  busyLabel?: string;
  isBusy?: boolean;
  icon?: React.ReactNode;
  className?: string;
}> = ({
  onConfirm,
  disabled = false,
  holdMs = 850,
  idleLabel,
  holdingLabel = "Keep holding...",
  busyLabel = "Processing...",
  isBusy = false,
  icon,
  className = "",
}) => {
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const confirmedRef = useRef(false);

  const stopHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsHolding(false);
    if (!confirmedRef.current) setProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const startHold = () => {
    if (disabled || isBusy) return;
    confirmedRef.current = false;
    setIsHolding(true);
    startRef.current = performance.now();

    const step = (now: number) => {
      const pct = Math.min(100, ((now - startRef.current) / holdMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        confirmedRef.current = true;
        setIsHolding(false);
        setProgress(0);
        rafRef.current = null;
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  return (
    <button
      type="button"
      disabled={disabled || isBusy}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      className={`relative overflow-hidden select-none inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold text-xs transition-transform active:scale-[0.98] disabled:opacity-50 cursor-pointer ${className}`}
    >
      <span
        aria-hidden="true"
        style={{ width: `${progress}%` }}
        className={`absolute inset-y-0 left-0 bg-black/20 pointer-events-none ${
          isHolding ? "transition-none" : "transition-all duration-300 ease-out"
        }`}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {icon}
        <span>{isBusy ? busyLabel : isHolding ? holdingLabel : idleLabel}</span>
      </span>
    </button>
  );
};

/** Reel 2 #4: Tab Pill Glide (leading edge sprints ahead, trailing edge catches up) */
export interface SlidingTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
}

export const SlidingTabBar: React.FC<{
  tabs: SlidingTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
  pillClassName?: string;
  fullWidth?: boolean;
}> = ({
  tabs,
  activeTab,
  onChange,
  className = "",
  pillClassName = "bg-white shadow-xs",
  fullWidth = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const syncPill = useCallback(
    (movingRight?: boolean) => {
      const target = buttonRefs.current[activeTab];
      const pill = pillRef.current;
      if (!target || !pill) return;

      if (movingRight === true) {
        pill.style.transition =
          "width 170ms cubic-bezier(0.22, 1.28, 0.36, 1), left 250ms cubic-bezier(0.16, 1, 0.3, 1)";
      } else if (movingRight === false) {
        pill.style.transition =
          "left 170ms cubic-bezier(0.22, 1.28, 0.36, 1), width 250ms cubic-bezier(0.16, 1, 0.3, 1)";
      } else {
        pill.style.transition =
          "left 220ms cubic-bezier(0.16, 1, 0.3, 1), width 220ms cubic-bezier(0.16, 1, 0.3, 1)";
      }

      pill.style.left = `${target.offsetLeft}px`;
      pill.style.width = `${target.offsetWidth}px`;
      pill.style.opacity = "1";
    },
    [activeTab],
  );

  useEffect(() => {
    syncPill();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => syncPill());
    ro.observe(container);
    return () => ro.disconnect();
  }, [syncPill]);

  const handleSelect = (id: string) => {
    const prevIdx = tabs.findIndex((t) => t.id === activeTab);
    const nextIdx = tabs.findIndex((t) => t.id === id);
    onChange(id);
    requestAnimationFrame(() => syncPill(nextIdx >= prevIdx));
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={`relative ${fullWidth ? "flex w-full" : "inline-flex"} p-1 rounded-xl bg-slate-200/60 gap-1 ${className}`}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        style={{ opacity: 0, left: 4, width: 0 }}
        className={`absolute top-1 bottom-1 rounded-lg pointer-events-none ${pillClassName}`}
      />
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonRefs.current[tab.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => handleSelect(tab.id)}
            className={`relative z-10 flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
              isActive ? "text-slate-900" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {tab.icon}
            <span className="truncate">{tab.label}</span>
            {typeof tab.badge === "number" && tab.badge > 0 && (
              <span
                className={`rounded-full px-1.5 text-[9px] font-mono leading-tight transition-transform duration-200 ${
                  isActive
                    ? "bg-slate-900/10 text-slate-800 scale-105"
                    : "bg-slate-300/70 text-slate-600"
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

/** Reel 2 #6 & Reel 1 #7: Button to Progress -> Done Morph */
export const ProgressMorphButton: React.FC<{
  state: "idle" | "loading" | "sent";
  idleLabel: string;
  loadingLabel: string;
  sentLabel?: string;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  icon?: React.ReactNode;
  className?: string;
}> = ({
  state,
  idleLabel,
  loadingLabel,
  sentLabel = "Done",
  onClick,
  type = "button",
  disabled = false,
  icon,
  className = "",
}) => (
  <button
    type={type}
    disabled={disabled || state === "loading"}
    onClick={onClick}
    className={`relative overflow-hidden inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold text-xs whitespace-nowrap transition-[transform,background-color,color,box-shadow] duration-300 active:scale-95 disabled:opacity-75 cursor-pointer ${
      state === "loading"
        ? "bg-blue-600 text-white"
        : state === "sent"
          ? "bg-emerald-600 text-white animate-badge-pop"
          : className
    }`}
  >
    {state === "loading" && (
      <span aria-hidden="true" className="absolute inset-0 skeleton-handoff pointer-events-none" />
    )}
    <span className="relative z-10 inline-flex items-center gap-1.5">
      {state === "sent" ? (
        <>
          <DrawCheckIcon className="w-3.5 h-3.5" />
          <span>{sentLabel}</span>
        </>
      ) : state === "loading" ? (
        <span>{loadingLabel}</span>
      ) : (
        <>
          {icon}
          <span>{idleLabel}</span>
        </>
      )}
    </span>
  </button>
);

/** Reel 2 #8: Search Expand */
export const ExpandableSearch: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}> = ({ value, onChange, placeholder = "Search..." }) => {
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const openSearch = () => {
    setExpanded(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const isOpen = expanded || value.length > 0;

  return (
    <div
      className={`flex items-center rounded-xl border bg-white/80 focus-within:ring-2 focus-within:ring-blue-600/35 transition-[width,border-color,background-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden h-8 ${
        isOpen
          ? "flex-1 border-blue-400 bg-white px-2.5 shadow-2xs"
          : "w-8 border-slate-200 hover:border-slate-400 justify-center cursor-pointer shrink-0"
      }`}
    >
      <button
        type="button"
        onClick={openSearch}
        aria-label="Search"
        className="shrink-0 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
      >
        <Search
          className={`w-3.5 h-3.5 transition-transform duration-300 ${
            isOpen ? "rotate-90 text-blue-600" : "rotate-0"
          }`}
        />
      </button>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onFocus={() => setExpanded(true)}
        onBlur={() => {
          if (!value) setExpanded(false);
        }}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`bg-transparent text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none transition-[width,margin,opacity] duration-300 ${
          isOpen ? "w-full ml-2 opacity-100" : "w-0 ml-0 opacity-0 pointer-events-none"
        }`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="ml-1 p-0.5 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

/** Reel 2 #10: Liquid Heart Button */
export const LiquidHeartButton: React.FC<{
  label?: string;
  activeLabel?: string;
  onToggle?: (active: boolean) => void;
}> = ({ label = "Favorite", activeLabel = "Favorited", onToggle }) => {
  const [liked, setLiked] = useState(false);

  const toggle = () => {
    const next = !liked;
    setLiked(next);
    onToggle?.(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap transition-[transform,background-color,border-color,color] cursor-pointer active:scale-95 ${
        liked
          ? "bg-rose-50 border-rose-200 text-rose-700"
          : "bg-white border-slate-200 text-slate-600 hover:border-rose-200 hover:text-rose-600"
      }`}
    >
      <Heart
        className={`w-3.5 h-3.5 transition-colors ${
          liked ? "fill-rose-500 text-rose-500 animate-liquid-slosh" : ""
        }`}
      />
      <span>{liked ? activeLabel : label}</span>
    </button>
  );
};

/**
 * Reel (DhB18uut7Kn): Number Odometer — each digit rolls smoothly into place.
 */
export const NumberOdometer: React.FC<{
  value: string;
  className?: string;
}> = ({ value, className = "" }) => {
  return (
    <span className={`inline-flex items-baseline overflow-hidden tabular-nums ${className}`}>
      {Array.from(value).map((ch, idx) => {
        const digit = ch >= "0" && ch <= "9" ? Number(ch) : null;
        if (digit === null) {
          return (
            <span key={`${idx}-${ch}`} className="inline-block">
              {ch}
            </span>
          );
        }
        return (
          <span
            key={idx}
            aria-hidden="true"
            className="relative inline-block h-[1.15em] w-[0.62em] overflow-hidden align-baseline"
          >
            <span
              className="flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ transform: `translate3d(0, -${digit * 10}%, 0)` }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n} className="h-[1.15em] leading-[1.15em] text-center block">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
      <span className="sr-only">{value}</span>
    </span>
  );
};

/**
 * Reel (DhB18uut7Kn): Text Decode — letters briefly scramble then resolve cleanly.
 */
const DECODE_GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";

export const TextDecode: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = "" }) => {
  const [decodeState, setDecodeState] = useState<{ source: string; step: number } | null>(null);
  const totalSteps = Math.min(12, Math.max(6, Math.ceil(text.length / 3)));

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let curStep = 0;
    const timer = window.setInterval(() => {
      curStep += 1;
      setDecodeState({ source: text, step: curStep });
      if (curStep >= totalSteps) {
        window.clearInterval(timer);
      }
    }, 32);

    return () => window.clearInterval(timer);
  }, [text, totalSteps]);

  const rendered =
    decodeState && decodeState.source === text && decodeState.step < totalSteps
      ? Array.from(text)
          .map((ch, i) => {
            const revealCount = Math.floor((decodeState.step / totalSteps) * text.length);
            if (ch === " " || ch === "·" || ch === "-" || i < revealCount) return ch;
            return DECODE_GLYPHS[(i * 7 + decodeState.step * 3) % DECODE_GLYPHS.length];
          })
          .join("")
      : text;

  return (
    <span className={className}>
      <span aria-hidden="true">{rendered}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
};

export interface StackedToastItem {
  id: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}

/**
 * Reel (DhB18uut7Kn): Toast Stack — notifications compress into a clean stack,
 * expanding smoothly on hover/focus.
 */
export const ToastStack: React.FC<{
  items: StackedToastItem[];
}> = ({ items }) => {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;

  return (
    <div
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className="fixed bottom-4 right-4 z-50 w-[min(340px,calc(100vw-2rem))] flex flex-col-reverse gap-2"
      aria-live="polite"
    >
      {items.map((item, idx) => {
        const depth = items.length - 1 - idx;
        const collapsedOffset = expanded ? 0 : Math.min(depth * 7, 14);
        const collapsedScale = expanded ? 1 : Math.max(0.92, 1 - depth * 0.035);
        return (
          <div
            key={item.id}
            style={{
              transform: `translate3d(0, ${collapsedOffset}px, 0) scale(${collapsedScale})`,
              zIndex: 50 - depth,
            }}
            className="animate-sheet-up glass-panel-strong rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs shadow-tinted-dark transition-transform duration-200 origin-bottom"
          >
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 truncate">{item.title}</div>
              {item.subtitle && (
                <div className="text-[11px] text-slate-600 truncate">{item.subtitle}</div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  onClick={item.onAction}
                  className="rounded-lg bg-slate-900 hover:bg-blue-600 text-white px-2.5 py-1 font-semibold whitespace-nowrap transition"
                >
                  {item.actionLabel}
                </button>
              )}
              {item.onDismiss && (
                <button
                  type="button"
                  onClick={item.onDismiss}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** Reel 1 #11: Cursor Ring Surface */
export const CursorRingSurface: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = "" }) => {
  const ringRef = useRef<HTMLDivElement>(null);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !ringRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    ringRef.current.style.opacity = "1";
    ringRef.current.style.transform = `translate3d(${x - 16}px, ${y - 16}px, 0)`;
  };

  const handleLeave = () => {
    if (ringRef.current) ringRef.current.style.opacity = "0";
  };

  return (
    <div
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        ref={ringRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 w-8 h-8 rounded-full border-2 border-teal-500/50 bg-teal-400/10 transition-opacity duration-150 z-20"
      />
      {children}
    </div>
  );
};

/** Reel 2 #9: Velocity Tilt Draggable Chip */
export const VelocityTiltBadge: React.FC<{ label: string }> = ({ label }) => {
  const badgeRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const offsetRef = useRef(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !badgeRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    offsetRef.current = Math.max(-70, Math.min(70, offsetRef.current + dx));
    const tilt = Math.max(-18, Math.min(18, dx * 1.4));
    badgeRef.current.style.transition = "none";
    badgeRef.current.style.transform = `translate3d(${offsetRef.current}px, 0, 0) rotate(${tilt}deg)`;
  };

  const onPointerUp = () => {
    draggingRef.current = false;
    offsetRef.current = 0;
    if (badgeRef.current) {
      badgeRef.current.style.transition = "transform 380ms cubic-bezier(0.22, 1.35, 0.36, 1)";
      badgeRef.current.style.transform = "translate3d(0px, 0, 0) rotate(0deg)";
    }
  };

  return (
    <div
      ref={badgeRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="select-none cursor-grab active:cursor-grabbing inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-sm"
    >
      <span>{label}</span>
    </div>
  );
};
