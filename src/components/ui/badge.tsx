import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-tight',
  {
    variants: {
      variant: {
        default: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#172B4D]',
        primary: 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]',
        success: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]',
        warning: 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]',
        error: 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]',
        neutral: 'border-[#E2E8F0] bg-[#F1F5F9] text-[#64748B]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, className }))} {...props} />
  );
}
