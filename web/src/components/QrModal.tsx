import { Check, Copy, ExternalLink, X } from 'lucide-preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useI18n } from '../i18n/context';
import { copyToClipboard } from '../utils/clipboard';
import { generateQrDataUri } from '../utils/qr';
import { ElementBadge } from './ElementBadge';
import { useToast } from './Toast';

export interface QrModalProps {
  open: boolean;
  title: string;
  url: string;
  profileName?: string;
  showDeepLinks?: boolean;
  onClose: () => void;
}

export function QrModal({
  open,
  title,
  url,
  profileName = 'Vasl Panel',
  showDeepLinks = true,
  onClose,
}: QrModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const qrDataUri = useMemo(() => (open && url ? generateQrDataUri(url) : ''), [open, url]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(profileName);
  const hashIdx = url.indexOf('#');
  const hiddifyHref =
    hashIdx !== -1 ? `hiddify://import/${url}` : `hiddify://import/${url}#${encodedTitle}`;
  const clashName = hashIdx !== -1 ? url.slice(hashIdx + 1) : encodedTitle;

  const deepLinks = [
    {
      label: 'v2rayNG',
      href: `v2rayng://install-config?url=${encodedUrl}`,
    },
    {
      label: 'Hiddify',
      href: hiddifyHref,
    },
    {
      label: 'Clash / Mihomo',
      href: `clash://install-config?url=${encodedUrl}&name=${clashName}`,
    },
    {
      label: 'Streisand',
      href: `streisand://import/${url}`,
    },
  ];

  const handleCopy = async () => {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopied(true);
      toast.success(t('copied'));
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-lab-950/75 p-4 backdrop-blur-sm animate-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="glass-card relative w-full max-w-md overflow-hidden shadow-2xl animate-modal-in">
        <div class="flex items-center justify-between gap-3 border-b border-lab-200/85 bg-lab-50/75 px-5 py-3.5 dark:border-lab-800 dark:bg-lab-950/60">
          <div class="flex items-center gap-3">
            <ElementBadge symbol="Cd" number="48" tone="emerald" size="sm" active />
            <div>
              <h3 class="text-sm font-extrabold text-lab-950 dark:text-lab-50">{title}</h3>
              <p class="mt-0.5 text-xs text-lab-500 dark:text-lab-400">{t('qrModalTitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            class="rounded-md p-1.5 text-lab-500 transition-colors hover:bg-lab-200/70 hover:text-lab-900 dark:text-lab-400 dark:hover:bg-lab-800 dark:hover:text-white"
            aria-label={t('close')}
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <div class="p-5 sm:p-6">
          <div class="mx-auto mb-5 flex h-56 w-56 items-center justify-center rounded-lg border-2 border-brand-500/30 bg-white p-3 shadow-inner">
            {qrDataUri && (
              <img
                src={qrDataUri}
                alt={title}
                class="h-full w-full rounded object-contain"
                draggable={false}
              />
            )}
          </div>

          <div class="space-y-1.5">
            <span class="text-xs font-semibold text-lab-600 dark:text-lab-300">
              {t('qrUrlLabel')}
            </span>
            <div class="flex items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={url}
                onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                class="input-field font-mono text-xs"
              />
              <button type="button" onClick={handleCopy} class="btn-primary shrink-0 px-3 py-2">
                {copied ? <Check class="h-4 w-4" /> : <Copy class="h-4 w-4" />}
                <span class="hidden sm:inline">{t('copy')}</span>
              </button>
            </div>
          </div>

          {showDeepLinks && (
            <div class="mt-5 border-t border-lab-200/80 pt-4 dark:border-lab-800">
              <p class="mb-2.5 text-xs font-semibold text-lab-600 dark:text-lab-300">
                {t('qrDirectImport')}
              </p>
              <div class="grid grid-cols-2 gap-2">
                {deepLinks.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    class="btn-secondary justify-between text-xs"
                  >
                    <span>{item.label}</span>
                    <ExternalLink class="h-3.5 w-3.5 opacity-70" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
