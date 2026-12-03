import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils.ts";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-md border border-line bg-card px-3 text-sm outline-none ring-stamp/30 placeholder:text-muted focus:ring-2",
        className,
      )}
      {...props}
    />
  );
}
