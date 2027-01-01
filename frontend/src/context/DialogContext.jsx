import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import ModalDialog from '../components/ModalDialog.jsx';

const DialogContext = createContext(null);

const TONE_STYLES = {
  danger: {
    iconWrap: 'bg-rose-100 text-rose-700',
    title: 'text-slate-900',
    confirmBtn: 'bg-rose-700 text-white hover:bg-rose-800 focus-visible:ring-rose-500'
  },
  warning: {
    iconWrap: 'bg-amber-100 text-amber-800',
    title: 'text-slate-900',
    confirmBtn: 'bg-amber-700 text-white hover:bg-amber-800 focus-visible:ring-amber-500'
  },
  primary: {
    iconWrap: 'bg-[#e7ecdf] text-[#234332]',
    title: 'text-slate-900',
    confirmBtn: 'bg-[#234332] text-white hover:bg-[#1a3326] focus-visible:ring-emerald-600'
  }
};

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [errorText, setErrorText] = useState('');
  const resolverRef = useRef(null);

  const settle = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setInputValue('');
    setErrorText('');
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setInputValue('');
      setErrorText('');
      setDialog({
        kind: 'confirm',
        tone: options.tone || 'danger',
        title: options.title || '',
        badge: options.badge || '',
        message: options.message || '',
        detail: options.detail || '',
        confirmLabel: options.confirmLabel || 'OK',
        cancelLabel: options.cancelLabel || 'Cancel'
      });
    });
  }, []);

  const prompt = useCallback((options) => {
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(null);
      }
      resolverRef.current = resolve;
      setInputValue(options.defaultValue || '');
      setErrorText('');
      setDialog({
        kind: 'prompt',
        tone: options.tone || 'primary',
        title: options.title || '',
        badge: options.badge || '',
        message: options.message || '',
        detail: options.detail || '',
        inputLabel: options.inputLabel || '',
        placeholder: options.placeholder || '',
        required: options.required !== false,
        requiredMessage: options.requiredMessage || 'Please enter a value.',
        confirmLabel: options.confirmLabel || 'Continue',
        cancelLabel: options.cancelLabel || 'Cancel'
      });
    });
  }, []);

  const handleClose = () => {
    if (!dialog) return;
    settle(dialog.kind === 'prompt' ? null : false);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!dialog) return;
    if (dialog.kind === 'prompt') {
      const trimmed = inputValue.trim();
      if (dialog.required && !trimmed) {
        setErrorText(dialog.requiredMessage);
        return;
      }
      settle(trimmed);
      return;
    }
    settle(true);
  };

  const tone = TONE_STYLES[dialog?.tone] || TONE_STYLES.primary;
  const Icon = dialog?.tone === 'danger' || dialog?.tone === 'warning' ? AlertTriangle : HelpCircle;

  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      {dialog && (
        <ModalDialog
          onClose={handleClose}
          aria-labelledby="vb-dialog-title"
          className="portal-modal max-w-md border border-[#dedfd3] p-0 shadow-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone.iconWrap}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                {dialog.badge && (
                  <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {dialog.badge}
                  </span>
                )}
                <h2 id="vb-dialog-title" className={`text-base font-semibold leading-snug ${tone.title}`}>
                  {dialog.title}
                </h2>
                {dialog.message && (
                  <p className="text-sm leading-relaxed text-slate-600">{dialog.message}</p>
                )}
                {dialog.detail && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-900">
                    {dialog.detail}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label={dialog.cancelLabel}
                className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            {dialog.kind === 'prompt' && (
              <div className="space-y-1.5">
                {dialog.inputLabel && (
                  <label htmlFor="vb-dialog-input" className="block text-xs font-semibold text-slate-700">
                    {dialog.inputLabel}
                  </label>
                )}
                <textarea
                  id="vb-dialog-input"
                  data-initial-focus=""
                  rows={3}
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (errorText) setErrorText('');
                  }}
                  placeholder={dialog.placeholder}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#234332] focus:outline-none focus:ring-2 focus:ring-[#234332]/20"
                />
                {errorText && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {errorText}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                data-initial-focus={dialog.kind === 'confirm' ? '' : undefined}
                onClick={handleClose}
                className="inline-flex min-h-9 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {dialog.cancelLabel}
              </button>
              <button
                type="submit"
                className={`inline-flex min-h-9 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${tone.confirmBtn}`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  return useContext(DialogContext);
}
