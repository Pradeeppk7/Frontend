import type { ReactNode } from 'react';

type SpinnerProps = {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
};

const SIZES = { sm: 'h-4 w-4 border-2', md: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-[3px]' };

/** Circular spinner. Inherits the text colour of its parent. */
export const Spinner = ({ size = 'md', className = '', label }: SpinnerProps) => (
  <span role={label ? 'status' : undefined} aria-label={label} className={`inline-flex items-center ${className}`}>
    <span
      aria-hidden="true"
      className={`${SIZES[size]} animate-spin rounded-full border-current border-r-transparent`}
    />
    {label ? <span className="sr-only">{label}</span> : null}
  </span>
);

/** Pulsing placeholder block. Pass sizing via className, e.g. "h-4 w-32". */
export const Skeleton = ({ className = '' }: { className?: string }) => (
  <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-slate-200/80 ${className}`} />
);

/** Full-panel loader for page-level waits such as checking a session. */
export const PanelLoader = ({ message = 'Loading…' }: { message?: string }) => (
  <div role="status" className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-10 text-slate-600 shadow-lg">
    <Spinner size="lg" className="text-slate-900" />
    <p className="text-sm font-medium">{message}</p>
  </div>
);

/** Three bouncing dots, used while the AI coach is composing a reply. */
export const TypingDots = ({ label = 'Thinking' }: { label?: string }) => (
  <span role="status" aria-label={label} className="inline-flex items-center gap-1">
    {[0, 150, 300].map((delay) => (
      <span
        key={delay}
        aria-hidden="true"
        className="h-2 w-2 animate-bounce rounded-full bg-slate-400"
        style={{ animationDelay: `${delay}ms` }}
      />
    ))}
  </span>
);

type LoadingButtonProps = {
  loading: boolean;
  loadingText?: string;
  children: ReactNode;
  className?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
};

/** Button that shows a spinner and locks itself while a request is in flight, preventing double submits. */
export const LoadingButton = ({
  loading,
  loadingText,
  children,
  className = '',
  type = 'button',
  disabled = false,
  onClick,
  title,
}: LoadingButtonProps) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled || loading}
    aria-busy={loading}
    title={title}
    className={`inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed ${className}`}
  >
    {loading ? <Spinner size="sm" /> : null}
    <span>{loading && loadingText ? loadingText : children}</span>
  </button>
);
