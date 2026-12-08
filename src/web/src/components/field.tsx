import { Input as BaseInput } from "@base-ui/react/input";
import type { ComponentProps, ReactElement } from "react";
import { fieldBox } from "./field-surface";

/** Base UI's `className` may be a state function; the box takes a plain
 * string so a site can only add utilities, never compute them per state. */
type InputProps = Omit<ComponentProps<typeof BaseInput>, "className"> & {
  className?: string;
};

/**
 * The `@base-ui/react` Input wrap site, wearing the control box: a native
 * `<input>` with Field integration (`value` + `onValueChange` controlled,
 * `defaultValue` uncontrolled). dependency-cruiser keeps the headless
 * primitive library behind `src/web/src/components/` so widget code never
 * imports the package directly.
 *
 * @example
 * <Input id="q" value={draft} onValueChange={setDraft} className={FIELD_CONTROL_HEIGHT} />
 */
export function Input({ className, ...props }: InputProps): ReactElement {
  return <BaseInput {...props} className={fieldBox(className)} />;
}
