import type { ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonStyles = cva("button", {
  variants: { variant: { primary: "primary", secondary: "secondary", hero: "hero-button" } },
  defaultVariants: { variant: "primary" },
});

export function Button({ asChild = false, variant, className, ...props }: ComponentProps<"button"> &
  VariantProps<typeof buttonStyles> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonStyles({ variant }), className)} {...props} />;
}
