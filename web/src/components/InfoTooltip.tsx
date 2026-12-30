import { AlertTriangle, HelpCircle } from 'lucide-preact';
import { createPortal } from 'preact/compat';
import { useCallback, useEffect, useId, useRef, useState } from 'preact/hooks';

export interface InfoTooltipProps {
  content: string;
  tone?: 'info' | 'warning';
  label?: string;
}

interface PopoverPos {
  top?: number;
  bottom?: number;
  left: number;
}

const TOOLTIP_WIDTH = 264;
const VIEWPORT_MARGIN = 12;

export function InfoTooltip({ content, tone = 'info', label = 'More info' }: InfoTooltipProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<PopoverPos>({ top: 0, left: 12 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLSpanElement>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const suppressFocusRef = useRef(false);
  const tooltipId = useId();

  const open = hovered || pinned;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = Math.min(TOOLTIP_WIDTH, Math.max(180, vw - VIEWPORT_MARGIN * 2));

    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - width - VIEWPORT_MARGIN));

    const preferTop = rect.top > 140;
    if (preferTop) {
      setPos({
        bottom: Math.max(VIEWPORT_MARGIN, vh - rect.top + 8),
        left,
      });
    } else {
      setPos({
        top: Math.min(vh - VIEWPORT_MARGIN, rect.bottom + 8),
        left,
      });
    }
  }, []);

  const clearLeaveTimer = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const openHover = useCallback(() => {
    clearLeaveTimer();
    updatePosition();
    setHovered(true);
  }, [updatePosition]);

  const scheduleHoverClose = useCallback(() => {
    clearLeaveTimer();
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 100);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setPinned(false);
        setHovered(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        suppressFocusRef.current = true;
        setPinned(false);
        setHovered(false);
        triggerRef.current?.focus();
        window.setTimeout(() => {
          suppressFocusRef.current = false;
        }, 0);
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);

    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, updatePosition]);

  useEffect(() => () => clearLeaveTimer(), []);

  const isWarning = tone === 'warning';

  const popoverNode = open ? (
    <span
      ref={popoverRef}
      id={tooltipId}
      role="tooltip"
      onMouseEnter={clearLeaveTimer}
      onMouseLeave={scheduleHoverClose}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        top: pos.top !== undefined ? `${pos.top}px` : undefined,
        bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
        left: `${pos.left}px`,
        width: `${TOOLTIP_WIDTH}px`,
        maxWidth: `calc(100vw - ${VIEWPORT_MARGIN * 2}px)`,
      }}
      class={`z-[90] block rounded-xl border px-3 py-2.5 text-start text-xs font-normal leading-relaxed shadow-2xl backdrop-blur-md animate-tooltip-in ${
        isWarning
          ? 'border-hazmat-400/55 bg-lab-950/95 text-hazmat-100'
          : 'border-brand-500/40 bg-lab-950/95 text-lab-50'
      }`}
    >
      {content}
    </span>
  ) : null;

  return (
    <span class="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={openHover}
        onMouseLeave={scheduleHoverClose}
        onFocus={() => {
          if (!suppressFocusRef.current) openHover();
        }}
        onBlur={scheduleHoverClose}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearLeaveTimer();
          if (pinned) {
            setPinned(false);
            setHovered(false);
          } else {
            updatePosition();
            setPinned(true);
          }
        }}
        class={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-[color,background-color,transform] duration-150 focus:outline-none focus:ring-2 focus:ring-brand-500/40 active:scale-95 ${
          isWarning
            ? 'text-hazmat-600 hover:bg-hazmat-500/15 dark:text-hazmat-400 dark:hover:bg-hazmat-500/20'
            : 'text-lab-400 hover:bg-brand-500/10 hover:text-brand-600 dark:text-lab-400 dark:hover:bg-brand-500/15 dark:hover:text-brand-300'
        }`}
      >
        {isWarning ? <AlertTriangle class="h-3.5 w-3.5" /> : <HelpCircle class="h-3.5 w-3.5" />}
      </button>

      {popoverNode && typeof document !== 'undefined'
        ? createPortal(popoverNode, document.body)
        : popoverNode}
    </span>
  );
}
