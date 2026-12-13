import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReferenceArea, ReferenceLine, ReferencePoint } from "./reference-tags";

afterEach(cleanup);

describe("reference tags outside a chart", () => {
  it.each([
    ["ReferenceLine", <ReferenceLine y={1} />],
    ["ReferenceArea", <ReferenceArea yMin={0} />],
    ["ReferencePoint", <ReferencePoint x={1} y={2} />],
  ])("%s names itself and the charts it belongs to", (tag, element) => {
    render(element);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(tag);
    expect(alert).toHaveTextContent(
      "must be a child of <LineChart>, <BarChart>, <AreaChart>, <ComboChart> or <ScatterChart>",
    );
  });
});
