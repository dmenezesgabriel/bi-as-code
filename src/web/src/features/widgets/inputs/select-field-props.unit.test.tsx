import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { Combobox } from "../../../components/combobox";
import { FakeFilterUrlPort } from "../../filters/fake-url-port";
import { Filter } from "../../filters/filter";
import { buildSelectFieldProps } from "./select-field-props";
import type { OptionItem, SelectValue } from "./types";

const ITEMS: OptionItem[] = [
  { value: "West", label: "West region" },
  { value: "North" },
];

function collection() {
  return Combobox.createItems(ITEMS, {
    getValue: (item) => item.value,
    getLabel: (item) => item.label ?? item.value,
  });
}

function regionFilter(): Filter<SelectValue> {
  return new Filter<SelectValue>("region", {}, new FakeFilterUrlPort(""));
}

function build(
  overrides: Partial<Parameters<typeof buildSelectFieldProps>[0]> = {},
) {
  const filter = regionFilter();
  return buildSelectFieldProps({
    id: "region",
    title: "Region",
    filter,
    collection: collection(),
    loading: false,
    placeholder: undefined,
    valueColumn: "region",
    items: ITEMS,
    currentValue: filter.value,
    multiple: false,
    search: true,
    clear: true,
    ...overrides,
  });
}

function popupProps(props: { popup: ReactElement }): {
  label: string;
  search: boolean;
  clear: boolean;
  onSelectAll?: (values: readonly string[]) => void;
} {
  return props.popup.props as {
    label: string;
    search: boolean;
    clear: boolean;
    onSelectAll?: (values: readonly string[]) => void;
  };
}

describe("buildSelectFieldProps — placeholder", () => {
  it("derives the placeholder from the bound column", () => {
    expect(build().placeholder).toBe("Select Region");
  });

  it("falls back to a generic placeholder without a column", () => {
    expect(build({ valueColumn: undefined }).placeholder).toBe("Select Option");
  });

  it("lets an explicit placeholder win", () => {
    expect(build({ placeholder: "Pick a region" }).placeholder).toBe(
      "Pick a region",
    );
  });
});

describe("buildSelectFieldProps — labels", () => {
  it("prefers an option's label over its value", () => {
    expect(build().labelFor("West")).toBe("West region");
  });

  it("shows the value for an option without a label", () => {
    expect(build().labelFor("North")).toBe("North");
  });

  it("shows the value when no option holds it", () => {
    expect(build().labelFor("Atlantis")).toBe("Atlantis");
  });
});

describe("buildSelectFieldProps — popup", () => {
  it("labels the popup with the title and keeps single-mode search", () => {
    const shared = build();
    const popup = popupProps(shared);

    expect(isValidElement(shared.popup)).toBe(true);
    expect(popup.label).toBe("Region");
    expect(popup.search).toBe(true);
    expect(popup.clear).toBe(true);
  });

  it("falls back to the placeholder as the popup label", () => {
    expect(popupProps(build({ title: undefined })).label).toBe("Select Region");
  });

  it("keeps the search box out of multi mode", () => {
    expect(popupProps(build({ multiple: true })).search).toBe(false);
  });

  it("offers Select All only to a multi-select bound to a filter", () => {
    expect(popupProps(build()).onSelectAll).toBeUndefined();
    expect(
      popupProps(build({ filter: undefined, multiple: true })).onSelectAll,
    ).toBeUndefined();
    expect(popupProps(build({ multiple: true })).onSelectAll).toBeTypeOf(
      "function",
    );
  });

  it("unions the filtered options into the filter's held value", () => {
    const filter = regionFilter();
    filter.normalize(["West"]);
    const props = build({ filter, multiple: true, currentValue: ["West"] });

    popupProps(props).onSelectAll!(["North", "West"]);

    expect(filter.value).toEqual(["West", "North"]);
  });
});
