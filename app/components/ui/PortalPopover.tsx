"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface PortalPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  align?: "left" | "right";
  direction?: "down" | "up";
  /** Preferred panel width in px (clamped to viewport on narrow mobile screens). */
  width?: number;
  /** Maximum height in px (clamped to available viewport space). */
  maxHeight?: number;
  className?: string;
  children: React.ReactNode;
}

interface PopoverStyle {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

const MARGIN = 8;

/**
 * Viewport-aware popover rendered in document.body via React Portal.
 * Immune to ancestor `overflow-hidden` or `overflow-y-auto` clipping and z-index stacking bugs.
 */
export default function PortalPopover({
  open,
  onClose,
  anchorRef,
  align = "left",
  direction = "down",
  width = 340,
  maxHeight = 520,
  className = "",
  children,
}: PortalPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<PopoverStyle | null>(null);

  const reposition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const panelWidth = Math.min(width, vw - MARGIN * 2);
    let left = align === "right" ? rect.right - panelWidth : rect.left;
    left = Math.max(MARGIN, Math.min(left, vw - panelWidth - MARGIN));

    const spaceBelow = vh - rect.bottom - MARGIN * 2;
    const spaceAbove = rect.top - MARGIN * 2;
    const preferUp = direction === "up" ? spaceAbove >= 200 || spaceAbove > spaceBelow : spaceBelow < 240 && spaceAbove > spaceBelow;

    if (preferUp) {
      setStyle({
        bottom: Math.max(MARGIN, vh - rect.top + MARGIN),
        left,
        width: panelWidth,
        maxHeight: Math.max(180, Math.min(maxHeight, spaceAbove)),
      });
    } else {
      setStyle({
        top: Math.max(MARGIN, rect.bottom + MARGIN),
        left,
        width: panelWidth,
        maxHeight: Math.max(180, Math.min(maxHeight, spaceBelow)),
      });
    }
  }, [anchorRef, align, direction, width, maxHeight]);

  useLayoutEffect(() => {
    if (!open) {
      setStyle(null);
      return;
    }
    reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, anchorRef, reposition]);

  if (!open || typeof document === "undefined" || !style) return null;

  return createPortal(
    <div
      ref={panelRef}
      style={{
        position: "fixed",
        top: style.top,
        bottom: style.bottom,
        left: style.left,
        width: style.width,
        maxHeight: style.maxHeight,
      }}
      className={`z-[70] flex flex-col rounded-2xl border border-line bg-surface shadow-lift animate-fade-in ${className}`}
    >
      {children}
    </div>,
    document.body,
  );
}
