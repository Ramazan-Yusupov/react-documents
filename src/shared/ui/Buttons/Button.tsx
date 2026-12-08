import { cn } from '@/shared/lib';
import { type ButtonHTMLAttributes, forwardRef } from 'react';
import { LoadingUI } from '../LoadErr/LoadingUI';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'dangerOutline' | 'outline' | 'ghost';
  title?: string;
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = 'outline',
      size = 'md',
      className,
      title,
      icon,
      isLoading,
      fullWidth,
      disabled,
      ...props
    },
    ref,
  ) => {
    const label = title ?? children;
    const tooltip = typeof label === 'string' ? label : undefined;
    const baseStyles =
      'min-w-0 max-w-full overflow-hidden font-semibold rounded-lg transition-all flex items-center justify-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed!';

    const variants = {
      primary: 'bg-blue-500 hover:bg-blue-600 text-white shadow-md disabled:hover:bg-blue-500',
      secondary: 'bg-gray-300 hover:bg-gray-400 text-gray-900 disabled:hover:bg-gray-300',
      danger: 'bg-red-500 hover:bg-red-600 text-white disabled:hover:bg-red-500',
      dangerOutline: 'border-2 border-red-500 bg-transparent text-red-400 hover:bg-red-500/10',
      outline:
        'border-2 hover:border-white/50 border-white text-white bg-transparent disabled:border-gray-600 ',
      ghost: 'hover:bg-white/10 text-white disabled:bg-white/10',
    };

    const sizes = {
      sm: 'px-3 py-1.5 text-sm',
      md: 'px-4 py-2 text-base',
      lg: 'px-6 py-3 text-lg',
    };

    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        title={tooltip}
        className={cn(baseStyles, variants[variant], sizes[size], fullWidth && 'w-full', className)}
        {...props}
      >
        {(isLoading || icon) && (
          <span className="shrink-0">
            {isLoading ? <LoadingUI isLoading size="sm" text="" /> : icon}
          </span>
        )}
        <span className="min-w-0 truncate">{label}</span>
      </button>
    );
  },
);
