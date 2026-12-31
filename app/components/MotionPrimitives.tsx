'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { AnimatePresence, LazyMotion, MotionConfig, m } from 'motion/react';

/**
 * Silky luxury fintech spring (Stripe / Linear feel):
 * critically smooth (~0.94 damping ratio), zero micro-ringing, velvety settle.
 */
export const LUXURY_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 34,
  mass: 0.75,
};

export const LUXURY_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const ROUTE_START_EVENT = 'ops:route-progress-start';

/**
 * Programmatically start the top route progress bar & smart loading pill
 * for programmatic navigations (`router.push` in MonthFilter, Pagination, etc.).
 */
export function triggerRouteProgress() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ROUTE_START_EVENT));
  }
}

// Dynamic import keeps domMax (~24KB) completely off the initial JS critical path
const loadMotionFeatures = () =>
  import('@/lib/motion-features').then((res) => res.default);

const INTERACTIVE_SELECTOR =
  'button:not(:disabled):not(.no-tactile), .btn-tactile:not(:disabled), [role="radio"]:not(:disabled)';

/**
 * Detects whether a button's computed background color is dark (supports rgb(), rgba(),
 * Tailwind CSS v4 oklch()/oklab(), and color(srgb ...)).
 * Returns null if transparent/near-transparent.
 */
function detectDarkSurface(bgColor: string): boolean | null {
  if (!bgColor || bgColor === 'transparent') return null;

  const okMatch = bgColor.match(/okl(?:ch|ab)\(\s*([\d.]+)(%?)(?:[^/]*)(?:\/\s*([\d.]+%?))?\s*\)/i);
  if (okMatch) {
    let alpha = 1;
    if (okMatch[3]) {
      alpha = okMatch[3].endsWith('%') ? parseFloat(okMatch[3]) / 100 : parseFloat(okMatch[3]);
    }
    if (alpha < 0.2) return null;
    const lightness = okMatch[2] === '%' ? parseFloat(okMatch[1]) / 100 : parseFloat(okMatch[1]);
    return lightness < 0.64;
  }

  const rgbMatch = bgColor.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i);
  if (rgbMatch) {
    let alpha = 1;
    if (rgbMatch[4]) {
      alpha = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
    }
    if (alpha < 0.2) return null;
    const lum = 0.299 * parseFloat(rgbMatch[1]) + 0.587 * parseFloat(rgbMatch[2]) + 0.114 * parseFloat(rgbMatch[3]);
    return lum < 145;
  }

  const srgbMatch = bgColor.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
  if (srgbMatch) {
    const alpha = srgbMatch[4] !== undefined ? parseFloat(srgbMatch[4]) : 1;
    if (alpha < 0.2) return null;
    const lum = 0.299 * parseFloat(srgbMatch[1]) + 0.587 * parseFloat(srgbMatch[2]) + 0.114 * parseFloat(srgbMatch[3]);
    return lum < 0.58;
  }

  return null;
}

function getButtonPalette(el: HTMLElement) {
  const style = window.getComputedStyle(el);
  const isDarkDoc = document.documentElement.classList.contains('dark');
  const isDarkSurface = detectDarkSurface(style.backgroundColor);
  const darkSurface = isDarkSurface !== null ? isDarkSurface : isDarkDoc;

  if (darkSurface) {
    return {
      borderRadius: style.borderRadius || '8px',
      ripple: 'rgba(255, 255, 255, 0.34)',
      ring: 'rgba(255, 255, 255, 0.36)',
      sheen: 'rgba(255, 255, 255, 0.24)',
      spotlight: 'rgba(255, 255, 255, 0.17)',
      hoverBorder: 'rgba(255, 255, 255, 0.22)',
    };
  }

  return {
    borderRadius: style.borderRadius || '8px',
    ripple: 'rgba(20, 20, 19, 0.14)',
    ring: 'rgba(20, 20, 19, 0.22)',
    sheen: 'rgba(20, 20, 19, 0.075)',
    spotlight: 'rgba(20, 20, 19, 0.075)',
    hoverBorder: 'rgba(20, 20, 19, 0.16)',
  };
}

/**
 * TactileFeedback — Ultra-smooth, zero-React-mutation GPU interaction layer:
 * 1. Hover (mouse): lock-stepped lifted overlay (zero rect jump), diagonal satin sheen,
 *    and lerp-smoothed liquid cursor spotlight (0% CPU when pointer is stationary).
 * 2. Press/Click (all devices): conflict-free min-duration [data-pressed] tactile feel
 *    + silky radial ink-ripple from tap point + refined outer halo ring.
 */
function TactileFeedback() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let activeHoverEl: HTMLElement | null = null;
    let hoverHost: HTMLDivElement | null = null;
    let hoverSpot: HTMLSpanElement | null = null;
    let hoverRect: DOMRect | null = null;
    let spotHalf = 48;

    // Lerp spotlight state (stops RAF automatically when converged -> 0% idle CPU)
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let lerpRaf = 0;

    // Active pressed button tracking (keeps fast 20ms clicks feeling weighted without double-animation clash)
    let pressedEl: HTMLElement | null = null;
    let pressedAt = 0;
    let releaseTimer = 0;

    const stopLerp = () => {
      if (lerpRaf) {
        cancelAnimationFrame(lerpRaf);
        lerpRaf = 0;
      }
    };

    const tickSpotlight = () => {
      lerpRaf = 0;
      if (!hoverSpot) return;

      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.22;
      currentY += dy * 0.22;
      hoverSpot.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;

      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
        lerpRaf = requestAnimationFrame(tickSpotlight);
      }
    };

    const clearHoverOverlay = () => {
      stopLerp();
      if (hoverHost) {
        const oldHost = hoverHost;
        hoverHost = null;
        hoverSpot = null;
        oldHost.style.opacity = '0';
        window.setTimeout(() => oldHost.remove(), 200);
      }
      activeHoverEl = null;
      hoverRect = null;
    };

    const releasePressed = () => {
      if (!pressedEl) return;
      const target = pressedEl;
      const elapsed = performance.now() - pressedAt;
      const remaining = Math.max(0, 105 - elapsed);

      window.clearTimeout(releaseTimer);
      if (remaining === 0) {
        delete target.dataset.pressed;
        if (pressedEl === target) pressedEl = null;
      } else {
        releaseTimer = window.setTimeout(() => {
          delete target.dataset.pressed;
          if (pressedEl === target) pressedEl = null;
        }, remaining);
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;

      const rawTarget = e.target as HTMLElement | null;
      const target = rawTarget?.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;

      if (target === activeHoverEl) return;
      clearHoverOverlay();
      if (!target) return;

      const rect = target.getBoundingClientRect();
      if (rect.width < 26 || rect.height < 24 || rect.width > 680 || rect.height > 180) return;

      const layer = layerRef.current;
      if (!layer) return;

      const palette = getButtonPalette(target);
      const isAbsolute = target.classList.contains('absolute');
      activeHoverEl = target;
      hoverRect = rect;

      const host = document.createElement('div');
      host.style.position = 'fixed';
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.top}px`;
      host.style.width = `${rect.width}px`;
      host.style.height = `${rect.height}px`;
      host.style.borderRadius = palette.borderRadius;
      host.style.overflow = 'hidden';
      host.style.pointerEvents = 'none';
      host.style.boxShadow = `inset 0 0 0 1px ${palette.hoverBorder}`;
      host.style.opacity = '0';
      host.style.transform = 'translate3d(0, 0, 0) scale(1)';
      host.style.transition =
        'opacity 170ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      host.style.willChange = 'transform, opacity';

      // Liquid cursor-following specular spotlight
      const spotSize = Math.max(84, Math.min(164, rect.width * 0.72));
      spotHalf = spotSize / 2;
      const spot = document.createElement('span');
      spot.style.position = 'absolute';
      spot.style.left = '0px';
      spot.style.top = '0px';
      spot.style.width = `${spotSize}px`;
      spot.style.height = `${spotSize}px`;
      spot.style.borderRadius = '9999px';
      spot.style.background = `radial-gradient(circle, ${palette.spotlight} 0%, transparent 72%)`;
      spot.style.willChange = 'transform';

      currentX = e.clientX - rect.left - spotHalf;
      currentY = e.clientY - rect.top - spotHalf;
      targetX = currentX;
      targetY = currentY;
      spot.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;

      // Crisp one-shot satin sheen sweeping across the button on cursor enter
      const sheen = document.createElement('span');
      sheen.style.position = 'absolute';
      sheen.style.top = '-25%';
      sheen.style.bottom = '-25%';
      sheen.style.left = '0px';
      sheen.style.width = '46%';
      sheen.style.background = `linear-gradient(90deg, transparent 0%, ${palette.sheen} 50%, transparent 100%)`;
      sheen.style.willChange = 'transform, opacity';

      host.appendChild(spot);
      host.appendChild(sheen);
      layer.appendChild(host);

      hoverHost = host;
      hoverSpot = spot;

      // Lock-step hover entrance with CSS button lift on the very next paint frame (zero jump!)
      requestAnimationFrame(() => {
        if (hoverHost !== host) return;
        host.style.opacity = '1';
        if (!isAbsolute) {
          host.style.transform = 'translate3d(0, -1.5px, 0) scale(1.012)';
        }
      });

      const sheenAnim = sheen.animate(
        [
          { transform: 'translate3d(-130%, 0, 0) skewX(-18deg)', opacity: 0.95 },
          { transform: 'translate3d(280%, 0, 0) skewX(-18deg)', opacity: 0.1 },
        ],
        {
          duration: 560,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );
      sheenAnim.onfinish = () => sheen.remove();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!activeHoverEl || !hoverSpot || !hoverRect) return;
      targetX = e.clientX - hoverRect.left - spotHalf;
      targetY = e.clientY - hoverRect.top - spotHalf;
      if (!lerpRaf) {
        lerpRaf = requestAnimationFrame(tickSpotlight);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const layer = layerRef.current;
      if (!layer) return;

      const rawTarget = e.target as HTMLElement | null;
      const target = rawTarget?.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!target) return;

      const rect = target.getBoundingClientRect();
      if (rect.width < 18 || rect.height < 18 || rect.width > 680 || rect.height > 200) return;

      const palette = getButtonPalette(target);

      // 1. Conflict-free tactile press state (single CSS transition, min 105ms hold)
      if (pressedEl && pressedEl !== target) {
        delete pressedEl.dataset.pressed;
      }
      window.clearTimeout(releaseTimer);
      pressedEl = target;
      pressedAt = performance.now();
      target.dataset.pressed = 'true';

      // Match hover overlay compression while pressed
      if (hoverHost && activeHoverEl === target && !target.classList.contains('absolute')) {
        hoverHost.style.transform = 'translate3d(0, 0.5px, 0) scale(0.955)';
      }

      // 2. Refined expanding outer halo ring
      const ring = document.createElement('div');
      ring.style.position = 'fixed';
      ring.style.left = `${rect.left}px`;
      ring.style.top = `${rect.top}px`;
      ring.style.width = `${rect.width}px`;
      ring.style.height = `${rect.height}px`;
      ring.style.borderRadius = palette.borderRadius;
      ring.style.pointerEvents = 'none';
      ring.style.border = `1.5px solid ${palette.ring}`;
      ring.style.willChange = 'transform, opacity';
      layer.appendChild(ring);

      const ringAnim = ring.animate(
        [
          { transform: 'scale(1)', opacity: 0.85 },
          { transform: 'scale(1.045, 1.13)', opacity: 0 },
        ],
        {
          duration: 360,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );
      ringAnim.onfinish = () => ring.remove();
      window.setTimeout(() => ring.remove(), 440);

      // 3. Silky radial ink-ripple expanding cleanly from exact tap point
      const host = document.createElement('div');
      host.style.position = 'fixed';
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.top}px`;
      host.style.width = `${rect.width}px`;
      host.style.height = `${rect.height}px`;
      host.style.borderRadius = palette.borderRadius;
      host.style.overflow = 'hidden';
      host.style.pointerEvents = 'none';

      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const maxDist = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
      const diameter = Math.max(48, maxDist * 2.2);

      const wave = document.createElement('span');
      wave.style.position = 'absolute';
      wave.style.left = `${x - diameter / 2}px`;
      wave.style.top = `${y - diameter / 2}px`;
      wave.style.width = `${diameter}px`;
      wave.style.height = `${diameter}px`;
      wave.style.borderRadius = '9999px';
      wave.style.background = `radial-gradient(circle, ${palette.ripple} 0%, ${palette.ripple} 58%, transparent 100%)`;
      wave.style.willChange = 'transform, opacity';

      host.appendChild(wave);
      layer.appendChild(host);

      const anim = wave.animate(
        [
          { transform: 'scale(0.06)', opacity: 0.95 },
          { transform: 'scale(1)', opacity: 0 },
        ],
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        }
      );

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        host.remove();
      };
      anim.onfinish = cleanup;
      window.setTimeout(cleanup, 620);
    };

    const handlePointerUp = () => {
      if (hoverHost && activeHoverEl && !activeHoverEl.classList.contains('absolute')) {
        hoverHost.style.transform = 'translate3d(0, -1.5px, 0) scale(1.012)';
      }
      releasePressed();
    };

    const handleScrollOrBlur = () => {
      clearHoverOverlay();
      releasePressed();
    };

    document.addEventListener('pointerover', handlePointerOver, { capture: true, passive: true });
    document.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
    document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
    window.addEventListener('pointerup', handlePointerUp, { capture: true, passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { capture: true, passive: true });
    document.addEventListener('pointerleave', handleScrollOrBlur, { passive: true });
    window.addEventListener('scroll', handleScrollOrBlur, { capture: true, passive: true });
    window.addEventListener('blur', handleScrollOrBlur);

    return () => {
      window.clearTimeout(releaseTimer);
      if (pressedEl) delete pressedEl.dataset.pressed;
      clearHoverOverlay();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('pointerup', handlePointerUp, true);
      window.removeEventListener('pointercancel', handlePointerUp, true);
      document.removeEventListener('pointerleave', handleScrollOrBlur);
      window.removeEventListener('scroll', handleScrollOrBlur, true);
      window.removeEventListener('blur', handleScrollOrBlur);
    };
  }, []);

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[300] overflow-hidden"
    />
  );
}

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadMotionFeatures}>
      <MotionConfig transition={LUXURY_SPRING}>
        <TactileFeedback />
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatRupiah(val: number): string {
  return idrFormatter.format(Math.round(val));
}

/**
 * AnimatedCurrency — Zero-rerender 60-120fps RAF counter for Rupiah balances.
 * - Matches exact SSR value on initial render (zero hydration mismatch, zero "Rp 0" flash).
 * - Smoothly glides between values when switching Branch, Month, or loading live stats.
 */
export function AnimatedCurrency({
  value,
  className,
  duration = 460,
}: {
  value: number;
  className?: string;
  duration?: number;
}) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const prevValueRef = useRef<number>(value);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const from = prevValueRef.current;
    const to = value;
    prevValueRef.current = to;

    if (from === to || duration <= 0) {
      el.textContent = formatRupiah(to);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    const diff = to - from;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Quintic ease-out: immediate start, ultra-silky deceleration
      const eased = 1 - Math.pow(1 - progress, 5);
      const current = from + diff * eased;

      if (spanRef.current) {
        spanRef.current.textContent = formatRupiah(progress < 1 ? current : to);
      }

      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration]);

  return (
    <span ref={spanRef} className={className}>
      {formatRupiah(value)}
    </span>
  );
}

/**
 * Precision 3-dot animated loading indicator for compact inline loading cues.
 */
export function LuxuryDots({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden="true">
      <span className="luxury-dot w-1.5 h-1.5 rounded-full bg-current" />
      <span className="luxury-dot luxury-dot-2 w-1.5 h-1.5 rounded-full bg-current" />
      <span className="luxury-dot luxury-dot-3 w-1.5 h-1.5 rounded-full bg-current" />
    </span>
  );
}

/**
 * TopRouteProgress — Continuous zero-rerender RAF asymptotic 3px progress bar
 * + AnimatePresence smooth floating loading capsule on route/branch/filter changes.
 */
export function TopRouteProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [visible, setVisible] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [showPill, setShowPill] = useState(false);

  const barRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(false);
  const progressRef = useRef(0);
  const rafRef = useRef(0);
  const lastFrameRef = useRef(0);
  const pillShownAtRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const lastRouteRef = useRef(routeKey);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const stopRaf = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  };

  useEffect(() => {
    const trickle = (now: number) => {
      if (!activeRef.current) {
        rafRef.current = 0;
        return;
      }
      const dt = Math.min(0.064, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      // Smooth continuous asymptotic approach toward 0.91 (zero stepped jumps!)
      const remaining = 0.91 - progressRef.current;
      progressRef.current += remaining * (1 - Math.exp(-dt * 2.6));

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${progressRef.current.toFixed(4)})`;
      }
      rafRef.current = requestAnimationFrame(trickle);
    };

    const startProgress = () => {
      clearTimers();
      stopRaf();

      activeRef.current = true;
      progressRef.current = 0.08;
      pillShownAtRef.current = 0;
      setFinishing(false);
      setVisible(true);
      setShowPill(false);

      requestAnimationFrame(() => {
        if (barRef.current) {
          barRef.current.style.transition = 'none';
          barRef.current.style.transform = 'scaleX(0.08)';
        }
        lastFrameRef.current = performance.now();
        rafRef.current = requestAnimationFrame(trickle);
      });

      timersRef.current.push(
        window.setTimeout(() => {
          if (!activeRef.current) return;
          pillShownAtRef.current = performance.now();
          setShowPill(true);
        }, 100),
        // Safety fallback if navigation is aborted
        window.setTimeout(() => {
          activeRef.current = false;
          stopRaf();
          setShowPill(false);
          setVisible(false);
          setFinishing(false);
        }, 8000)
      );
    };

    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return;
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      if (nextUrl.origin !== window.location.origin) return;

      const currentFull = `${window.location.pathname}${window.location.search}`;
      const nextFull = `${nextUrl.pathname}${nextUrl.search}`;
      if (currentFull === nextFull) return;

      startProgress();
    };

    document.addEventListener('click', handleClick, true);
    window.addEventListener(ROUTE_START_EVENT, startProgress);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener(ROUTE_START_EVENT, startProgress);
      clearTimers();
      stopRaf();
    };
  }, []);

  // Complete smoothly to 1.0 and fade out cleanly when Next.js route/query settles
  useEffect(() => {
    if (lastRouteRef.current === routeKey) return;
    lastRouteRef.current = routeKey;

    clearTimers();
    if (!activeRef.current) return;

    activeRef.current = false;
    stopRaf();
    setFinishing(true);

    if (barRef.current) {
      barRef.current.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out 100ms';
      barRef.current.style.transform = 'scaleX(1)';
    }

    const elapsedSincePill = pillShownAtRef.current ? performance.now() - pillShownAtRef.current : 260;
    const pillHideDelay = pillShownAtRef.current ? Math.max(0, 240 - elapsedSincePill) : 0;

    timersRef.current.push(
      window.setTimeout(() => setShowPill(false), pillHideDelay),
      window.setTimeout(() => {
        setVisible(false);
        setFinishing(false);
      }, Math.max(360, pillHideDelay + 180))
    );
  }, [routeKey]);

  return (
    <>
      {visible && (
        <div
          aria-hidden="true"
          className="fixed top-0 inset-x-0 z-[250] h-[3px] pointer-events-none overflow-hidden bg-line/35"
        >
          <div
            ref={barRef}
            className="h-full w-full bg-[#141413] dark:bg-[#F3F3EE] origin-left relative overflow-hidden"
            style={{
              opacity: finishing ? 0 : 1,
              willChange: 'transform, opacity',
            }}
          >
            <span className="btn-loading-sheen absolute inset-0 block" />
          </div>
        </div>
      )}

      <AnimatePresence>
        {showPill && (
          <m.div
            key="route-loading-pill"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: LUXURY_EASE }}
            className="fixed bottom-20 md:bottom-5 right-4 md:right-6 z-[240] pointer-events-none flex items-center gap-2.5 bg-surface border border-line-strong text-ink px-4 py-2.5 rounded-full shadow-[0_12px_30px_rgba(20,20,19,0.16)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.65)]"
          >
            <span className="relative flex h-3.5 w-3.5 items-center justify-center shrink-0">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-line-strong border-t-ink animate-spin" />
            </span>
            <span className="text-xs font-semibold tracking-tight">Memuat data</span>
            <LuxuryDots className="text-muted" />
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}

/**
 * Subtle GPU-only entrance wrapper for top-level sections/cards.
 * Short 6px glide + 240ms duration keeps UI immediately interactive.
 */
export function SubtleReveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}
