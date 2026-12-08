import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border-0 px-4 text-xs font-bold transition-all duration-150 hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:cursor-wait disabled:opacity-60",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-sm hover:bg-forest-600",
        secondary: "gap-2 bg-sage-50 text-sage-600 hover:bg-sage-100",
        outline:
          "gap-2 border border-input bg-background text-secondary-foreground hover:bg-accent hover:text-accent-foreground",
        ghost:
          "size-8 min-h-8 rounded-lg p-0 text-xl leading-none text-sage-500 hover:bg-sage-50 hover:text-primary",
        destructive: "bg-destructive text-white hover:bg-coral-600",
        white: "min-h-9 gap-2 bg-white text-xs text-forest-600",
        link: "min-h-0 bg-transparent p-0 text-inherit shadow-none hover:translate-y-0 hover:text-primary",
      },
      size: {
        default: "",
        sm: "min-h-8 px-3",
        lg: "min-h-12 px-5",
        icon: "size-8 min-h-8 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends
    ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
