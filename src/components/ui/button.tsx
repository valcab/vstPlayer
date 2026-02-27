import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "outline" | "ghost";
};

export function Button({
  className,
  variant = "default",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "default" &&
          "border-zinc-950 bg-zinc-950 text-white hover:bg-zinc-800 focus:ring-zinc-950",
        variant === "outline" &&
          "border-zinc-300 bg-white text-zinc-950 hover:bg-zinc-100 focus:ring-zinc-400",
        variant === "ghost" &&
          "border-transparent bg-transparent text-zinc-700 hover:bg-zinc-100 focus:ring-zinc-300",
        className
      )}
      {...props}
    />
  );
}
