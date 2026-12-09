import { useMemo, type ReactElement } from "react";
import { Combobox } from "../../../components/combobox";
import { buildSelectFieldProps } from "./select-field-props";
import { MultiSelectField, SingleSelectField } from "./select-fields";
import { singleSelectValue, toSelectionArray } from "./select-value";
import type { FilterSelectProps } from "./types";
import { useSelectInput } from "./use-select-input";

/**
 * The combobox core shared by `<Dropdown>` and `<MultiSelect>`
 * (`multiple` switches the selection shape): `data`+`valueColumn` derive
 * options from a ```sql fence — filtered live by the `filters` cascade —
 * while `options` supplies static entries (prop wins over rows on a shared
 * value, evidence's `combinedOptions` precedence). The bound page filter
 * carries the `valueColumn` predicate and the array-tolerant URL codec, so
 * `?id=West` and `?id=["a","b"]` both decode; a stale URL value clears only
 * once a loaded, non-empty option set proves it stale — pending or empty
 * sets keep it (evidence's four validation states). The option-source + value
 * lifecycle this shares with `<ButtonGroup>` lives in `use-select-input.ts`;
 * the shared field props (placeholder, label lookup, popup) come from
 * `buildSelectFieldProps`, and the per-mode rendering lives in
 * `select-fields.tsx`.
 *
 * @example
 * <FilterSelect id="region" data="orders" valueColumn="region" title="Region" multiple={false} />
 */
export function FilterSelect({
  id,
  data,
  valueColumn,
  labelColumn,
  options,
  filters,
  title,
  placeholder,
  selectFirst = false,
  search = true,
  clear = true,
  initialValue,
  multiple,
  defaultTopN,
}: FilterSelectProps): ReactElement {
  const { filter, items, loading, failure } = useSelectInput({
    id,
    data,
    valueColumn,
    labelColumn,
    options,
    filters,
    title,
    initialValue,
    multiple,
    selectFirst,
    defaultTopN,
  });
  const collection = useMemo(
    () =>
      Combobox.createItems(items, {
        getValue: (item) => item.value,
        getLabel: (item) => item.label ?? item.value,
      }),
    [items],
  );

  if (failure) return failure;

  const rawValue = filter?.value;
  const shared = buildSelectFieldProps({
    id,
    title,
    filter,
    collection,
    loading,
    placeholder,
    valueColumn,
    items,
    currentValue: rawValue,
    multiple,
    search,
    clear,
  });
  const values = toSelectionArray(rawValue);
  if (multiple) {
    return <MultiSelectField {...shared} search={search} values={values} />;
  }
  return <SingleSelectField {...shared} value={singleSelectValue(rawValue)} />;
}
