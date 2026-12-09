import type { ReactElement } from "react";
import { Switch } from "../../../components/switch";
import {
  fieldBox,
  FIELD_CONTROL_HEIGHT,
  FIELD_LABEL_ROW_OFFSET,
} from "../../../components/field-surface";
import { usePageFilter } from "../../filters/use-page-filter";
import { titleCase } from "./option-items";
import type { ToggleProps } from "./types";

// Its label sits inline in the box, so the box takes the label row's place;
// `shadow-elevation-1` is this row's own lift off the bar, not the box's.
const rowBase = fieldBox(
  `flex ${FIELD_LABEL_ROW_OFFSET} ${FIELD_CONTROL_HEIGHT} w-fit items-center gap-3 px-3 py-2 shadow-elevation-1`,
);

const switchClass =
  "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-secondary transition-colors data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-60";

const thumbClass =
  "absolute start-0.5 block size-4 rounded-full bg-field shadow-sm transition-transform data-checked:translate-x-4 data-checked:bg-primary-foreground";

/**
 * The `<Toggle>` MDX widget — a boolean switch filter input (evidence's
 * `toggle`). `?id=` IS the emitted boolean — `invert` flips the stored
 * value, so the switch's checked face is `value XOR invert` — and the
 * value never predicates (`column: false`): it is consumed through
 * `{{params.id}}` interpolation only. Writes `?id=true`/`?id=false`; the
 * param is never deleted by toggling.
 *
 * @example
 * <Toggle id="large_orders" label="Large orders" />
 * <Toggle id="show_inactive" label="Show inactive" invert />
 */
export function Toggle({
  id,
  label,
  invert = false,
  initialValue,
}: ToggleProps): ReactElement {
  const filter = usePageFilter<boolean>(
    id,
    {
      column: false,
      deserialize: (raw) => raw === "true",
      initialValue: initialValue ?? false,
    },
    {
      title: label ?? titleCase(id),
      format: (value) => (value ? "On" : "Off"),
    },
  );
  const face = (filter?.value ?? false) !== invert;
  // The Switch renders a real (visually hidden) checkbox under this id, so
  // a native <label htmlFor> both names it — base-ui resolves the label to
  // aria-labelledby — and activates it: a label click toggles natively,
  // with no handler in our code to double-fire against the switch's own.
  const faceId = `${id}-face`;

  return (
    <div className={`${rowBase} ${filter ? "" : "opacity-60"}`}>
      <label
        htmlFor={faceId}
        className={`min-w-0 flex-1 truncate select-none ${filter ? "cursor-pointer" : "cursor-not-allowed"}`}
      >
        {label ?? titleCase(id)}
      </label>
      <Switch.Root
        id={faceId}
        checked={face}
        onCheckedChange={(faceChecked) => {
          if (filter) filter.value = faceChecked !== invert;
        }}
        disabled={!filter}
        className={switchClass}
      >
        <Switch.Thumb className={thumbClass} />
      </Switch.Root>
    </div>
  );
}
