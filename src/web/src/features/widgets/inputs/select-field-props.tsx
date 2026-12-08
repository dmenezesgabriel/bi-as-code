import type { ComboboxItemCollection } from "../../../components/combobox";
import type { Filter } from "../../filters/filter";
import { titleCase } from "./option-items";
import { SelectPopup, type SelectFieldProps } from "./select-fields";
import { selectAllValues } from "./select-value";
import type { OptionItem, SelectValue } from "./types";

/** The resolved state `FilterSelect` hands the field builder. */
export interface SelectFieldPropsInput {
  readonly id: string;
  readonly title: string | undefined;
  readonly filter: Filter<SelectValue> | undefined;
  readonly collection: ComboboxItemCollection<OptionItem, string>;
  readonly loading: boolean;
  readonly placeholder: string | undefined;
  readonly valueColumn: string | undefined;
  readonly items: readonly OptionItem[];
  readonly currentValue: SelectValue | undefined;
  readonly multiple: boolean;
  readonly search: boolean;
  readonly clear: boolean;
}

/**
 * The presentation contract the single- and multi-select renderings share:
 * the resolved placeholder, the value→label lookup, and the portalized popup
 * wired to the field's mode — a search box in single mode only, `Select All`
 * only for a multi-select bound to a filter.
 *
 * @example
 * const shared = buildSelectFieldProps({ ...state, id, multiple: false, ... });
 * return <SingleSelectField {...shared} value={value} />;
 */
export function buildSelectFieldProps(
  input: SelectFieldPropsInput,
): SelectFieldProps {
  const placeholder = resolvePlaceholder(input.placeholder, input.valueColumn);
  return {
    id: input.id,
    title: input.title,
    filter: input.filter,
    collection: input.collection,
    loading: input.loading,
    placeholder,
    labelFor: (value) => labelForValue(input.items, value),
    popup: (
      <SelectPopup
        label={input.title ?? placeholder}
        search={!input.multiple && input.search}
        clear={input.clear}
        onSelectAll={selectAllHandler(input)}
      />
    ),
  };
}

function resolvePlaceholder(
  placeholder: string | undefined,
  valueColumn: string | undefined,
): string {
  if (placeholder !== undefined) return placeholder;
  if (valueColumn === undefined) return "Select Option";
  return `Select ${titleCase(valueColumn)}`;
}

function labelForValue(items: readonly OptionItem[], value: string): string {
  return items.find((item) => item.value === value)?.label ?? value;
}

function selectAllHandler(
  input: SelectFieldPropsInput,
): ((values: readonly string[]) => void) | undefined {
  const { multiple, filter, currentValue } = input;
  if (!multiple || !filter) return undefined;
  return (values) => {
    filter.value = selectAllValues(currentValue, values);
  };
}
