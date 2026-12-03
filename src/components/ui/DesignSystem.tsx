"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/* ========================================
   Design System Components
   Built on top of the new token architecture
   ======================================== */

// ========================================
// Button Component
// ========================================

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "destructive" | "success" | "khalifa" | "nour" | "office" | "inbox";
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  loading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: "left" | "right";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      icon,
      iconPosition = "left",
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles = "inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 ease-out select-none";
    
    const variantStyles = {
      primary: "btn btn-primary",
      secondary: "btn btn-secondary",
      outline: "btn btn-outline",
      ghost: "btn btn-ghost",
      destructive: "btn btn-destructive",
      success: "btn btn-success",
      khalifa: "btn btn-khalifa",
      nour: "btn btn-nour",
      office: "btn btn-office",
      inbox: "btn btn-inbox",
    };

    const sizeStyles = {
      xs: "btn-xs",
      sm: "btn-sm",
      md: "btn-md",
      lg: "btn-lg",
      xl: "btn-xl",
    };

    return (
      <button
        ref={ref}
        className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
        disabled={disabled || loading}
        aria-busy={loading}
        {...props}
      >
        {loading ? (
          <svg
            className="animate-spin h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="3"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        ) : icon && iconPosition === "left" ? (
          <span className="flex-shrink-0">{icon}</span>
        ) : null}
        {children}
        {icon && iconPosition === "right" && <span className="flex-shrink-0">{icon}</span>}
      </button>
    );
  }
);

Button.displayName = "Button";

// ========================================
// Card Component
// ========================================

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "elevated" | "outlined" | "glass" | "khalifa" | "nour" | "office" | "inbox";
  interactive?: boolean;
  padding?: "none" | "sm" | "md" | "lg" | "xl";
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant = "default", interactive = false, padding = "md", children, ...props }, ref) => {
    const variantStyles = {
      default: "card",
      elevated: "card card-elevated",
      outlined: "card card-outlined",
      glass: "card card-glass",
      khalifa: "card card-khalifa",
      nour: "card card-nour",
      office: "card card-office",
      inbox: "card card-inbox",
    };

    const paddingStyles = {
      none: "",
      sm: "p-2",
      md: "p-4",
      lg: "p-6",
      xl: "p-8",
    };

    const interactiveStyles = interactive ? "card-interactive cursor-pointer" : "";

    return (
      <div
        ref={ref}
        className={cn(variantStyles[variant], paddingStyles[padding], interactiveStyles, className)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";

// Card sub-components
export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {}

export const CardHeader = React.forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn("mb-4 border-b border-border-primary pb-4", className)} {...props}>
      {children}
    </div>
  )
);

CardHeader.displayName = "CardHeader";

export interface CardTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {}

export const CardTitle = React.forwardRef<HTMLHeadingElement, CardTitleProps>(
  ({ className, children, ...props }, ref) => (
    <h3
      ref={ref}
      className={cn("text-h4 font-bold text-fg-primary", className)}
      {...props}
    >
      {children}
    </h3>
  )
);

CardTitle.displayName = "CardTitle";

export interface CardDescriptionProps extends React.HTMLAttributes<HTMLParagraphElement> {}

export const CardDescription = React.forwardRef<HTMLParagraphElement, CardDescriptionProps>(
  ({ className, children, ...props }, ref) => (
    <p
      ref={ref}
      className={cn("text-body-sm text-fg-secondary mt-1", className)}
      {...props}
    >
      {children}
    </p>
  )
);

CardDescription.displayName = "CardDescription";

export interface CardContentProps extends React.HTMLAttributes<HTMLDivElement> {}

export const CardContent = React.forwardRef<HTMLDivElement, CardContentProps>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn("py-4", className)} {...props}>
      {children}
    </div>
  )
);

CardContent.displayName = "CardContent";

export interface CardFooterProps extends React.HTMLAttributes<HTMLDivElement> {}

export const CardFooter = React.forwardRef<HTMLDivElement, CardFooterProps>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn("flex items-center justify-end gap-2 pt-4 border-t border-border-primary", className)}
      {...props}
    >
      {children}
    </div>
  )
);

CardFooter.displayName = "CardFooter";

// ========================================
// Input Component
// ========================================

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, icon, id, ...props }, ref) => {
    const inputId = id || React.useId();

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-ui-label font-medium text-fg-secondary mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-fg-tertiary">
              {icon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            className={cn(
              "input",
              icon && "pl-10",
              error && "input-error",
              className
            )}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            {...props}
          />
        </div>
        {error && (
          <p id={`${inputId}-error`} className="mt-1.5 text-ui-caption text-status-error-fg" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${inputId}-hint`} className="mt-1.5 text-ui-caption text-fg-tertiary">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";

// ========================================
// Textarea Component
// ========================================

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, hint, id, ...props }, ref) => {
    const textareaId = id || React.useId();

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={textareaId}
            className="block text-ui-label font-medium text-fg-secondary mb-1.5"
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          className={cn("input min-h-[100px] resize-y", error && "input-error", className)}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={error ? `${textareaId}-error` : hint ? `${textareaId}-hint` : undefined}
          {...props}
        />
        {error && (
          <p id={`${textareaId}-error`} className="mt-1.5 text-ui-caption text-status-error-fg" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${textareaId}-hint`} className="mt-1.5 text-ui-caption text-fg-tertiary">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";

// ========================================
// Badge Component
// ========================================

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "primary" | "success" | "warning" | "error" | "info" | "processing" | "khalifa" | "nour" | "office";
  size?: "sm" | "md" | "lg";
  dot?: boolean;
  dotColor?: string;
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = "default", size = "md", dot, dotColor, children, ...props }, ref) => {
    const variantStyles = {
      default: "badge badge-default",
      primary: "badge badge-primary",
      success: "badge badge-success",
      warning: "badge badge-warning",
      error: "badge badge-error",
      info: "badge badge-info",
      processing: "badge badge-processing",
      khalifa: "badge badge-khalifa",
      nour: "badge badge-nour",
      office: "badge badge-office",
    };

    const sizeStyles = {
      sm: "badge-sm",
      md: "badge-md",
      lg: "badge-lg",
    };

    return (
      <span
        ref={ref}
        className={cn("inline-flex items-center gap-1", variantStyles[variant], sizeStyles[size], className)}
        {...props}
      >
        {dot && (
          <span
            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: dotColor || "currentColor" }}
          />
        )}
        {children}
      </span>
    );
  }
);

Badge.displayName = "Badge";

// ========================================
// Avatar Component
// ========================================

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string;
  alt?: string;
  fallback?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  shape?: "circle" | "square";
}

export const Avatar = React.forwardRef<HTMLDivElement, AvatarProps>(
  ({ className, src, alt, fallback, size = "md", shape = "circle", ...props }, ref) => {
    const sizeStyles = {
      xs: "avatar-xs",
      sm: "avatar-sm",
      md: "avatar-md",
      lg: "avatar-lg",
      xl: "avatar-xl",
      "2xl": "avatar-2xl",
    };

    const shapeStyles = {
      circle: "rounded-full",
      square: "rounded-lg",
    };

    const [imageError, setImageError] = React.useState(false);

    if (src && !imageError) {
      return (
        <div
          ref={ref}
          className={cn("avatar relative inline-block overflow-hidden", sizeStyles[size], shapeStyles[shape], className)}
          {...props}
        >
          <img
            src={src}
            alt={alt || ""}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
          />
        </div>
      );
    }

    return (
      <div
        ref={ref}
        className={cn("avatar relative inline-block overflow-hidden flex items-center justify-center bg-bg-tertiary", sizeStyles[size], shapeStyles[shape], className)}
        {...props}
      >
        <span className="avatar-fallback text-ui-label font-medium text-fg-secondary">
          {fallback || alt?.charAt(0).toUpperCase() || "?"}
        </span>
      </div>
    );
  }
);

Avatar.displayName = "Avatar";

// ========================================
// Table Component
// ========================================

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ className, children, ...props }, ref) => (
    <div className="table-container overflow-x-auto">
      <table ref={ref} className={cn("w-full", className)} {...props}>
        {children}
      </table>
    </div>
  )
);

Table.displayName = "Table";

export const TableHeader = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, children, ...props }, ref) => (
    <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props}>
      {children}
    </thead>
  )
);

TableHeader.displayName = "TableHeader";

export const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, children, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props}>
      {children}
    </tbody>
  )
);

TableBody.displayName = "TableBody";

export const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr ref={ref} className={cn("table-row", className)} {...props} />
  )
);

TableRow.displayName = "TableRow";

export const TableHead = React.forwardRef<HTMLTableCellElement, React.ThHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <th ref={ref} className={cn("table-header text-left", className)} {...props} />
  )
);

TableHead.displayName = "TableHead";

export const TableCell = React.forwardRef<HTMLTableCellElement, React.TdHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <td ref={ref} className={cn("table-cell", className)} {...props} />
  )
);

TableCell.displayName = "TableCell";

export const TableCaption = React.forwardRef<HTMLTableCaptionElement, React.HTMLAttributes<HTMLTableCaptionElement>>(
  ({ className, ...props }, ref) => (
    <caption ref={ref} className={cn("text-body-sm text-fg-muted py-4", className)} {...props} />
  )
);

TableCaption.displayName = "TableCaption";

// ========================================
// Tabs Component
// ========================================

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  orientation?: "horizontal" | "vertical";
}

export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  ({ className, defaultValue, value, onValueChange, orientation = "horizontal", children, ...props }, ref) => {
    const [activeTab, setActiveTab] = React.useState(defaultValue || "");
    
    const handleTabChange = (tabValue: string) => {
      setActiveTab(tabValue);
      onValueChange?.(tabValue);
    };

    const contextValue = React.useMemo(
      () => ({ activeTab, onTabChange: handleTabChange, orientation }),
      [activeTab, handleTabChange, orientation]
    );

    return (
      <TabsContext.Provider value={contextValue}>
        <div ref={ref} className={cn("flex flex-col", className)} {...props}>
          {children}
        </div>
      </TabsContext.Provider>
    );
  }
);

Tabs.displayName = "Tabs";

interface TabsContextType {
  activeTab: string;
  onTabChange: (value: string) => void;
  orientation: "horizontal" | "vertical";
}

const TabsContext = React.createContext<TabsContextType | null>(null);

function useTabsContext() {
  const context = React.useContext(TabsContext);
  if (!context) {
    throw new Error("Tabs components must be used within Tabs");
  }
  return context;
}

export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {}

export const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
  ({ className, children, ...props }, ref) => {
    const { orientation } = useTabsContext();
    return (
      <div
        ref={ref}
        role="tablist"
        aria-orientation={orientation}
        className={cn("tabs-container flex", orientation === "vertical" ? "flex-col" : "", className)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

TabsList.displayName = "TabsList";

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  disabled?: boolean;
}

export const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
  ({ className, value, disabled, children, ...props }, ref) => {
    const { activeTab, onTabChange, orientation } = useTabsContext();
    const isActive = activeTab === value;

    return (
      <button
        ref={ref}
        role="tab"
        aria-selected={isActive}
        aria-controls={`tabs-panel-${value}`}
        id={`tabs-trigger-${value}`}
        data-state={isActive ? "active" : "inactive"}
        disabled={disabled}
        onClick={() => !disabled && onTabChange(value)}
        className={cn(
          "tabs-trigger",
          orientation === "vertical" ? "justify-start" : "",
          className
        )}
        {...props}
      >
        {children}
      </button>
    );
  }
);

TabsTrigger.displayName = "TabsTrigger";

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
  ({ className, value, children, ...props }, ref) => {
    const { activeTab } = useTabsContext();
    const isActive = activeTab === value;

    if (!isActive) return null;

    return (
      <div
        ref={ref}
        role="tabpanel"
        id={`tabs-panel-${value}`}
        aria-labelledby={`tabs-trigger-${value}`}
        className={cn("animate-in", className)}
        {...props}
      >
        {children}
      </div>
    );
  }
);

TabsContent.displayName = "TabsContent";

// ========================================
// Dropdown/Select Component
// ========================================

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  icon?: React.ReactNode;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
  placeholder?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, hint, options, placeholder, id, ...props }, ref) => {
    const selectId = id || React.useId();

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-ui-label font-medium text-fg-secondary mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            className={cn("dropdown-trigger input appearance-none", error && "input-error", className)}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? `${selectId}-error` : hint ? `${selectId}-hint` : undefined}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-fg-tertiary">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
        {error && (
          <p id={`${selectId}-error`} className="mt-1.5 text-ui-caption text-status-error-fg" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${selectId}-hint`} className="mt-1.5 text-ui-caption text-fg-tertiary">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

Select.displayName = "Select";

// ========================================
// Modal/Dialog Component
// ========================================

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
}

export function Modal({ open, onOpenChange, title, description, children, size = "md" }: ModalProps) {
  if (!open) return null;

  const sizeStyles = {
    sm: "max-w-[24rem]",
    md: "max-w-[32rem]",
    lg: "max-w-[48rem]",
    xl: "max-w-[64rem]",
    full: "max-w-[90vw]",
  };

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onOpenChange(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onOpenChange(false);
    }
  };

  return (
    <div
      className="modal-overlay fixed inset-0 z-[var(--z-modal-backdrop)] flex items-center justify-center p-4 animate-in"
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "modal-title" : undefined}
      aria-describedby={description ? "modal-description" : undefined}
    >
      <div
        className={cn("modal-container w-full animate-in", sizeStyles[size])}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || description) && (
          <div className="modal-header">
            {title && (
              <h2 id="modal-title" className="modal-title">
                {title}
              </h2>
            )}
            {description && (
              <p id="modal-description" className="modal-description">
                {description}
              </p>
            )}
          </div>
        )}
        <div className="modal-content">{children}</div>
      </div>
    </div>
  );
}

// ========================================
// Toast Component
// ========================================

export interface ToastProps {
  id: string | number;
  title?: string;
  description?: string;
  variant?: "default" | "success" | "warning" | "error" | "info";
  onClose: (id: string | number) => void;
  duration?: number;
}

export function Toast({ id, title, description, variant = "default", onClose, duration = 5000 }: ToastProps) {
  React.useEffect(() => {
    const timer = setTimeout(() => onClose(id), duration);
    return () => clearTimeout(timer);
  }, [id, onClose, duration]);

  const variantStyles = {
    default: "toast toast-default",
    success: "toast toast-success",
    warning: "toast toast-warning",
    error: "toast toast-error",
    info: "toast toast-info",
  };

  return (
    <div className={cn("animate-in", variantStyles[variant])} role="alert">
      <div className="flex-1">
        {title && <div className="toast-title">{title}</div>}
        {description && <div className="toast-description">{description}</div>}
      </div>
      <button
        onClick={() => onClose(id)}
        className="flex-shrink-0 p-1 text-fg-tertiary hover:text-fg-primary transition-colors"
        aria-label="إغلاق"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

export interface ToastContainerProps {
  toasts: Array<ToastProps & { id: string | number }>;
  onClose: (id: string | number) => void;
}

export function ToastContainer({ toasts, onClose }: ToastContainerProps) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[var(--z-toast)] flex flex-col gap-2 w-[min(380px,calc(100vw-32px))]">
      {toasts.map((toast) => (
        <Toast key={toast.id} {...toast} onClose={onClose} />
      ))}
    </div>
  );
}

// ========================================
// Progress Component
// ========================================

export interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  variant?: "default" | "success" | "warning" | "error";
  showLabel?: boolean;
  size?: "sm" | "md" | "lg";
}

export const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, value, max = 100, variant = "default", showLabel = false, size = "md", ...props }, ref) => {
    const percentage = Math.max(0, Math.min(100, (value / max) * 100));

    const trackStyles = {
      sm: "h-1",
      md: "h-2",
      lg: "h-3",
    };

    const variantStyles = {
      default: "progress-indicator",
      success: "progress-indicator progress-indicator-success",
      warning: "progress-indicator progress-indicator-warning",
      error: "progress-indicator progress-indicator-error",
    };

    return (
      <div ref={ref} className={cn("w-full", className)} {...props}>
        <div className={cn("progress-track rounded-full overflow-hidden", trackStyles[size])}>
          <div
            className={cn(variantStyles[variant], "h-full rounded-full transition-all duration-300 ease-out")}
            style={{ width: `${percentage}%` }}
            role="progressbar"
            aria-valuenow={percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
        {showLabel && (
          <div className="mt-1 text-ui-caption font-medium text-fg-tertiary text-right">
            {Math.round(percentage)}%
          </div>
        )}
      </div>
    );
  }
);

Progress.displayName = "Progress";

// ========================================
// Skeleton Component
// ========================================

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "text" | "circular" | "rectangular";
  width?: string | number;
  height?: string | number;
}

export const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className, variant = "rectangular", width, height, ...props }, ref) => {
    const variantStyles = {
      text: "skeleton skeleton-text",
      circular: "skeleton skeleton-circular",
      rectangular: "skeleton skeleton-rectangular",
    };

    return (
      <div
        ref={ref}
        className={cn(variantStyles[variant], className)}
        style={{ width, height, minWidth: width, minHeight: height }}
        {...props}
        aria-hidden="true"
      />
    );
  }
);

Skeleton.displayName = "Skeleton";

// ========================================
// Divider Component
// ========================================

export interface DividerProps extends React.HTMLAttributes<HTMLHRElement> {
  variant?: "default" | "subtle" | "accent";
  orientation?: "horizontal" | "vertical";
  label?: string;
}

export const Divider = React.forwardRef<HTMLHRElement, DividerProps>(
  ({ className, variant = "default", orientation = "horizontal", label, ...props }, ref) => {
    const variantStyles = {
      default: "divider",
      subtle: "divider divider-subtle",
      accent: "divider divider-accent",
    };

    const orientationStyles = {
      horizontal: "w-full",
      vertical: "divider-vertical h-full",
    };

    if (orientation === "vertical") {
      return (
        <hr
          ref={ref}
          className={cn(variantStyles[variant], orientationStyles[orientation], className)}
          {...props}
          aria-orientation="vertical"
        />
      );
    }

    if (label) {
      return (
        <div className={cn("flex items-center gap-4", className)} {...props}>
          <hr className={cn("flex-1", variantStyles[variant])} aria-orientation="horizontal" />
          <span className="text-ui-caption text-fg-tertiary whitespace-nowrap">{label}</span>
          <hr className={cn("flex-1", variantStyles[variant])} aria-orientation="horizontal" />
        </div>
      );
    }

    return (
      <hr
        ref={ref}
        className={cn(variantStyles[variant], orientationStyles[orientation], className)}
        {...props}
        aria-orientation="horizontal"
      />
    );
  }
);

Divider.displayName = "Divider";

// ========================================
// Tooltip Component
// ========================================

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement;
  position?: "top" | "bottom" | "left" | "right";
  delay?: number;
}

export function Tooltip({ content, children, position = "top", delay = 200 }: TooltipProps) {
  const [isVisible, setIsVisible] = React.useState(false);
  const [timeoutId, setTimeoutId] = React.useState<NodeJS.Timeout | null>(null);

  const showTooltip = () => {
    const id = setTimeout(() => setIsVisible(true), delay);
    setTimeoutId(id);
  };

  const hideTooltip = () => {
    if (timeoutId) clearTimeout(timeoutId);
    setIsVisible(false);
  };

  const positionStyles = {
    top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
    bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
    left: "right-full top-1/2 -translate-y-1/2 mr-2",
    right: "left-full top-1/2 -translate-y-1/2 ml-2",
  };

  const arrowStyles = {
    top: "top-full left-1/2 -translate-x-1/2 border-t-[var(--bg-tertiary)]",
    bottom: "bottom-full left-1/2 -translate-x-1/2 border-b-[var(--bg-tertiary)]",
    left: "left-full top-1/2 -translate-y-1/2 border-l-[var(--bg-tertiary)]",
    right: "right-full top-1/2 -translate-y-1/2 border-r-[var(--bg-tertiary)]",
  };

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocus={showTooltip}
      onBlur={hideTooltip}
    >
      {children}
      {isVisible && (
        <div
          className={cn("tooltip absolute z-[var(--z-tooltip)] whitespace-nowrap animate-in", positionStyles[position])}
          role="tooltip"
        >
          <div className="relative">{content}</div>
          <div
            className={cn("absolute w-0 h-0 border-4 border-transparent", arrowStyles[position])}
          />
        </div>
      )}
    </div>
  );
}

// ========================================
// Accordion Component
// ========================================

export interface AccordionProps extends React.HTMLAttributes<HTMLDivElement> {
  type?: "single" | "multiple";
  value?: string | string[];
  onValueChange?: (value: string | string[]) => void;
  allowMultiple?: boolean;
}

export const Accordion = React.forwardRef<HTMLDivElement, AccordionProps>(
  ({ className, type = "single", value, onValueChange, allowMultiple = false, children, ...props }, ref) => {
    const [openItems, setOpenItems] = React.useState<string[]>(
      Array.isArray(value) ? value : value ? [value] : []
    );

    const handleToggle = (itemValue: string) => {
      let newOpenItems: string[];
      if (allowMultiple || type === "multiple") {
        newOpenItems = openItems.includes(itemValue)
          ? openItems.filter((v) => v !== itemValue)
          : [...openItems, itemValue];
      } else {
        newOpenItems = openItems.includes(itemValue) ? [] : [itemValue];
      }
      setOpenItems(newOpenItems);
      onValueChange?.(allowMultiple || type === "multiple" ? newOpenItems : newOpenItems[0] || "");
    };

    const contextValue = React.useMemo(
      () => ({ openItems, onToggle: handleToggle }),
      [openItems, handleToggle]
    );

    return (
      <AccordionContext.Provider value={contextValue}>
        <div ref={ref} className={cn("accordion", className)} {...props}>
          {children}
        </div>
      </AccordionContext.Provider>
    );
  }
);

Accordion.displayName = "Accordion";

interface AccordionContextType {
  openItems: string[];
  onToggle: (value: string) => void;
}

const AccordionContext = React.createContext<AccordionContextType | null>(null);

function useAccordionContext() {
  const context = React.useContext(AccordionContext);
  if (!context) {
    throw new Error("Accordion components must be used within Accordion");
  }
  return context;
}

export interface AccordionItemProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export const AccordionItem = React.forwardRef<HTMLDivElement, AccordionItemProps>(
  ({ className, value, children, ...props }, ref) => {
    const { openItems, onToggle } = useAccordionContext();
    const isOpen = openItems.includes(value);

    return (
      <div ref={ref} className={cn("accordion-item", className)} {...props}>
        {children}
      </div>
    );
  }
);

AccordionItem.displayName = "AccordionItem";

export interface AccordionTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {}

export const AccordionTrigger = React.forwardRef<HTMLButtonElement, AccordionTriggerProps>(
  ({ className, children, ...props }, ref) => {
    const { openItems, onToggle } = useAccordionContext();
    // We need to get the value from the parent AccordionItem
    // This is a simplified version - in practice you'd use a compound component pattern
    return (
      <button
        ref={ref}
        type="button"
        className={cn("accordion-trigger", className)}
        {...props}
      >
        <span className="flex-1">{children}</span>
        <svg
          className="accordion-icon w-4 h-4 flex-shrink-0 text-fg-tertiary"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
    );
  }
);

AccordionTrigger.displayName = "AccordionTrigger";

export interface AccordionContentProps extends React.HTMLAttributes<HTMLDivElement> {}

export const AccordionContent = React.forwardRef<HTMLDivElement, AccordionContentProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <div ref={ref} className={cn("accordion-content animate-in", className)} {...props}>
        {children}
      </div>
    );
  }
);

AccordionContent.displayName = "AccordionContent";

// ========================================
// Utility function (cn) - typically from clsx/tailwind-merge
// ========================================
// This is a simplified version - in production use clsx + tailwind-merge
