'use client';

import Link from 'next/link';
import { forwardRef, type ComponentPropsWithoutRef } from 'react';

type ButtonAppearance = {
  variant?: 'primary' | 'secondary' | 'ghost';
  iconOnly?: boolean;
  className?: string;
};

const variants = {
  primary: 'ui-button-primary',
  secondary: 'ui-button-secondary',
  ghost: 'ui-button-ghost',
};

function buttonClasses({ variant = 'primary', iconOnly, className }: ButtonAppearance) {
  return ['ui-button', 'ui-focus', variants[variant], iconOnly && 'ui-button-icon', className]
    .filter(Boolean).join(' ');
}

type ButtonProps = ComponentPropsWithoutRef<'button'> & ButtonAppearance;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, iconOnly, className, type = 'button', ...props }, ref,
) {
  return <button {...props} ref={ref} type={type} className={buttonClasses({ variant, iconOnly, className })} />;
});

type ButtonLinkProps = ComponentPropsWithoutRef<typeof Link> & ButtonAppearance;

export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  { variant, iconOnly, className, ...props }, ref,
) {
  return <Link {...props} ref={ref} className={buttonClasses({ variant, iconOnly, className })} />;
});
