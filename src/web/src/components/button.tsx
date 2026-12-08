import type { ComponentProps, ReactElement } from "react";
import { buttonSurface, type ButtonSurfaceVariant } from "./button-surface";

type ButtonProps = ComponentProps<"button"> & {
  variant?: ButtonSurfaceVariant;
};

/**
 * A native `<button>` wearing the shared chrome, so every header toggle, menu
 * trigger and pager arrow names one of two faces instead of restating the
 * class string. `type` defaults to `button` because none of these sites
 * submits a form; every other attribute (`aria-*`, `disabled`, `onClick`,
 * `title`) passes through untouched.
 *
 * @example
 * <Button variant="icon" aria-label="First page" disabled>«</Button>
 */
export function Button({
  variant = "ghost",
  type = "button",
  className,
  ...props
}: ButtonProps): ReactElement {
  return (
    <button
      {...props}
      type={type}
      className={buttonSurface(variant, className)}
    />
  );
}
