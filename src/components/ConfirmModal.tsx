import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  requireText?: string;
  checkboxLabel?: string;
  defaultCheckboxChecked?: boolean;
  busy?: boolean;
  onConfirm: (opts: { checked: boolean; typedText: string }) => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'danger',
  requireText,
  checkboxLabel,
  defaultCheckboxChecked = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [typedText, setTypedText] = useState('');
  const [checked, setChecked] = useState(defaultCheckboxChecked);

  useEffect(() => {
    if (open) {
      setTypedText('');
      setChecked(defaultCheckboxChecked);
    }
  }, [open, defaultCheckboxChecked]);

  if (!open) return null;

  const isDisabled = busy || (requireText ? typedText.trim() !== requireText : false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isDisabled) return;
    onConfirm({ checked, typedText: typedText.trim() });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-modal-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Tutup dialog"
            onClick={onCancel}
            disabled={busy}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>

        {checkboxLabel && (
          <label className="flex items-start gap-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-teal-700"
            />
            <span>{checkboxLabel}</span>
          </label>
        )}

        {requireText && (
          <label className="block text-sm">
            <span className="font-medium text-slate-700">
              Ketik <span className="font-mono font-bold text-rose-700">{requireText}</span> untuk melanjutkan
            </span>
            <input
              autoFocus
              required
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireText}
              className="mt-1.5 w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-mono"
            />
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={isDisabled}
            className={`px-4 py-2 text-sm font-medium text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
              variant === 'danger'
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
