import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Search, X } from 'lucide-react';

const CONTROL_BASE =
  'w-full rounded-[6px] border bg-rtg-surface text-rtg-text placeholder:text-rtg-text-disabled transition-colors duration-150 disabled:bg-rtg-surface-subtle disabled:text-rtg-text-disabled disabled:cursor-not-allowed';

const CONTROL_NORMAL = 'border-rtg-border-strong hover:border-[#9e9480]';
const CONTROL_ERROR = 'border-rtg-danger bg-[#fefcfc]';

interface FieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  className = '',
  children,
}: FieldProps) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="block text-xs font-medium text-rtg-text">
        {label}
        {required && (
          <span className="text-rtg-danger ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] text-rtg-text-muted leading-snug">{hint}</p>}
      {error && (
        <p role="alert" className="text-[11px] font-medium text-rtg-danger leading-snug">
          {error}
        </p>
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  mono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { hasError = false, mono = false, className = '', ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={hasError || undefined}
      className={`${CONTROL_BASE} ${hasError ? CONTROL_ERROR : CONTROL_NORMAL} h-9 px-3 text-xs ${mono ? 'font-mono tabular-nums' : ''} ${className}`}
      {...rest}
    />
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { hasError = false, className = '', children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={`${CONTROL_BASE} ${hasError ? CONTROL_ERROR : CONTROL_NORMAL} h-9 px-3 text-xs ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { hasError = false, className = '', rows = 3, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={hasError || undefined}
      className={`${CONTROL_BASE} ${hasError ? CONTROL_ERROR : CONTROL_NORMAL} px-3 py-2 text-xs leading-relaxed ${className}`}
      {...rest}
    />
  );
});

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel = 'Search',
  className = '',
}: SearchInputProps) {
  const id = useId();
  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        {ariaLabel}
      </label>
      <Search
        className="w-3.5 h-3.5 text-rtg-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${CONTROL_BASE} ${CONTROL_NORMAL} h-9 pl-8 pr-8 text-xs`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-rtg-text-muted hover:text-rtg-text rounded"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
