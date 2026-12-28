import type { ComponentPropsWithoutRef } from "react";

// Keep the native button semantics, including disabled and pressed states.
export function ToolButton({
  label,
  children,
  className = "",
  ...props
}: ComponentPropsWithoutRef<"button"> & { label: string }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={label}
      className={"tool " + className}
    >
      {children}
      <span role="tooltip" className="tip">
        {label}
      </span>
    </button>
  );
}
