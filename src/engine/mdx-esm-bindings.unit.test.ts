import { createProcessor } from "@mdx-js/mdx";
import type { Root } from "mdast";
import type { MdxjsEsm } from "mdast-util-mdxjs-esm";
import { describe, expect, it } from "vitest";
import { boundNames } from "./mdx-esm-bindings.js";

const processor = createProcessor({ format: "mdx" });

/** The single ESM block of a page body, as the MDX parser gives it. */
function esmOf(source: string): MdxjsEsm {
  const tree = processor.parse(source) as Root;
  const esm = tree.children.find((child) => child.type === "mdxjsEsm");
  if (esm === undefined) throw new Error(`no ESM block in ${source}`);
  return esm as MdxjsEsm;
}

describe("boundNames", () => {
  it.each<[block: string, expected: string[]]>([
    ["import Chart from './Chart.jsx'", ["Chart"]],
    ["import { Spark } from './Spark.jsx'", ["Spark"]],
    ["import { Spark as Flame } from './Spark.jsx'", ["Flame"]],
    ["import * as kit from './kit.js'", ["kit"]],
    // A side-effect import binds nothing.
    ["import './side.js'", []],
    ["export const Badge = 1", ["Badge"]],
    ["export const a = 1, b = 2", ["a", "b"]],
    ["export const { Dial, Gauge: Needle } = kit", ["Dial", "Needle"]],
    ["export const { a: { b: Deep } } = kit", ["Deep"]],
    ["export const [First, , Third] = list", ["First", "Third"]],
    ["export const { a, ...Rest } = kit", ["a", "Rest"]],
    ["export function Panel() {}", ["Panel"]],
    ["export class Gauge {}", ["Gauge"]],
    ["export default function NotFound() {}", ["NotFound"]],
    // An anonymous default export names nothing a tag could call.
    ["export default () => 1", []],
    ["export * as ns from './x.js'", ["ns"]],
    ["export * from './x.js'", []],
    // A re-export binds nothing in this module's scope: `A` is what is bound,
    // `B` is only the name another module imports it as.
    ["export const A = 1\nexport { A as B }", ["A"]],
    // A name inside a string is text, not a binding.
    ['export const label = "Table"', ["label"]],
  ])("reads %s", (block, expected) => {
    expect(boundNames(esmOf(block))).toEqual(expected);
  });

  it("reads nothing from an ESM node the parser did not give an ESTree program", () => {
    expect(
      boundNames({ type: "mdxjsEsm", value: "Table" } as MdxjsEsm),
    ).toEqual([]);
  });
});
