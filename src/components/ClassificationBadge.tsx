"use client";

import React from "react";
import { BookOpen, Star, ThumbsUp, Check, X } from "lucide-react";
import { CLASSIFICATION_META, type MoveClassification } from "@/lib/analysis/types";

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: "xs" | "sm" | "md" | "lg";
  showLabel?: boolean;
  className?: string;
}

export function ClassificationIcon({
  classification,
  size = "sm",
}: {
  classification: MoveClassification;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const iconPx = size === "xs" ? 9 : size === "sm" ? 11 : size === "md" ? 13 : 15;
  const textClass =
    size === "xs"
      ? "text-[8px] font-extrabold leading-none tracking-tighter"
      : size === "sm"
        ? "text-[10px] font-extrabold leading-none tracking-tight"
        : size === "md"
          ? "text-[11px] font-extrabold leading-none tracking-tight"
          : "text-[13px] font-extrabold leading-none tracking-tight";

  switch (classification) {
    case "book":
      return <BookOpen size={iconPx} strokeWidth={2.5} />;
    case "best":
      return <Star size={iconPx} fill="currentColor" strokeWidth={1.8} />;
    case "excellent":
      return <ThumbsUp size={iconPx} strokeWidth={2.5} />;
    case "good":
      return <Check size={iconPx} strokeWidth={3} />;
    case "miss":
      return <X size={iconPx} strokeWidth={3.2} />;
    default:
      return <span className={textClass}>{CLASSIFICATION_META[classification].symbol}</span>;
  }
}

export function ClassificationBadge({
  classification,
  size = "sm",
  showLabel = false,
  className = "",
}: ClassificationBadgeProps) {
  const meta = CLASSIFICATION_META[classification];
  const circleDim =
    size === "xs"
      ? "w-4 h-4"
      : size === "sm"
        ? "w-5 h-5"
        : size === "md"
          ? "w-6 h-6"
          : "w-7 h-7";

  if (showLabel) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${className}`}
        title={meta.description}
      >
        <span
          className="inline-flex items-center justify-center rounded-full w-4 h-4 text-white shrink-0"
          style={{ backgroundColor: meta.badgeBg }}
        >
          <ClassificationIcon classification={classification} size="xs" />
        </span>
        <span>{meta.label}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full text-white shrink-0 shadow-sm ring-1 ring-white/80 ${circleDim} ${className}`}
      style={{ backgroundColor: meta.badgeBg }}
      title={`${meta.label} (${meta.symbol}) — ${meta.description}`}
      aria-label={meta.label}
    >
      <ClassificationIcon classification={classification} size={size} />
    </span>
  );
}
