import { CheckCircle2, Info, X, XCircle } from 'lucide-preact';
import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useContext, useState } from 'preact/hooks';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  notify: (message: string, type?: ToastType) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = nextId++;
      setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
      window.setTimeout(() => {
        remove(id);
      }, 4200);
    },
    [remove],
  );

  const success = useCallback((msg: string) => notify(msg, 'success'), [notify]);
  const error = useCallback((msg: string) => notify(msg, 'error'), [notify]);
  const info = useCallback((msg: string) => notify(msg, 'info'), [notify]);

  return (
    <ToastContext.Provider value={{ notify, success, error, info }}>
      {children}
      <div
        class="pointer-events-none fixed bottom-5 end-5 z-50 flex max-w-sm flex-col gap-2.5"
        aria-live="polite"
      >
        {toasts.map((toast) => {
          const styles =
            toast.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-50/95 text-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-100'
              : toast.type === 'error'
                ? 'border-rose-500/30 bg-rose-50/95 text-rose-900 dark:bg-rose-950/90 dark:text-rose-100'
                : 'border-brand-500/30 bg-white/95 text-slate-900 dark:bg-slate-900/95 dark:text-slate-100';

          return (
            <div
              key={toast.id}
              class={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-xl transition-all ${styles}`}
            >
              {toast.type === 'success' && (
                <CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              )}
              {toast.type === 'error' && (
                <XCircle class="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              )}
              {toast.type === 'info' && (
                <Info class="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
              )}
              <span class="flex-1 leading-relaxed">{toast.message}</span>
              <button
                type="button"
                onClick={() => remove(toast.id)}
                class="rounded-md p-0.5 opacity-60 transition hover:opacity-100"
                aria-label="Dismiss"
              >
                <X class="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
