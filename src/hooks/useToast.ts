import { useState, useCallback, useRef, useEffect } from "react";

export type ToastType = "success" | "error" | "info" | "loading";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface Toast {
  id: string;
  message: string;
  type: ToastType;
  /** Second line, such as the model name or the error. */
  detail?: string;
  action?: ToastAction;
}

export interface ToastOptions {
  detail?: string;
  action?: ToastAction;
  /** Milliseconds before it hides; 0 keeps it until updated or dismissed. Defaults by type. */
  duration?: number;
}

const DEFAULT_DURATION: Record<ToastType, number> = { success: 3000, info: 4000, error: 8000, loading: 0 };

export const useToast = () => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<string, number>());

  const removeToast = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const schedule = useCallback((id: string, type: ToastType, duration?: number) => {
    window.clearTimeout(timers.current.get(id));
    const ms = duration ?? DEFAULT_DURATION[type];
    if (ms > 0) timers.current.set(id, window.setTimeout(() => removeToast(id), ms));
    else timers.current.delete(id);
  }, [removeToast]);

  /** Shows a pop-up and returns its id, for updateToast. */
  const addToast = useCallback((message: string, type: ToastType = "info", options: ToastOptions = {}) => {
    const id = Math.random().toString(36).slice(2, 11);
    setToasts(prev => [...prev, { id, message, type, detail: options.detail, action: options.action }]);
    schedule(id, type, options.duration);
    return id;
  }, [schedule]);

  /** Changes a pop-up in place, such as "Connecting" to "Connected". */
  const updateToast = useCallback((id: string, message: string, type: ToastType, options: ToastOptions = {}) => {
    setToasts(prev => prev.some(t => t.id === id)
      ? prev.map(t => (t.id === id ? { id, message, type, detail: options.detail, action: options.action } : t))
      : [...prev, { id, message, type, detail: options.detail, action: options.action }]);
    schedule(id, type, options.duration);
  }, [schedule]);

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach(timer => window.clearTimeout(timer));
  }, []);

  return { toasts, addToast, updateToast, removeToast };
};
