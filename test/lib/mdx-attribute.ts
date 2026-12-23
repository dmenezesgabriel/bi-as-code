import { createProcessor } from "@mdx-js/mdx";
import type { Root } from "mdast";
import type { MdxJsxAttribute } from "mdast-util-mdx-jsx";

const processor = createProcessor({ format: "mdx" });

/**
 * The value of one attribute on the first JSX element of a page source, as
 * the MDX compile parses it — the shape an attribute reader receives, so a
 * reader's own tests never restate the ESTree a page would produce.
 *
 * @example
 * attributeValue("<Table data={orders} />"); // the parsed `{orders}` expression
 */
export function attributeValue(
  source: string,
  name = "data",
): MdxJsxAttribute["value"] {
  const tree = processor.parse(source) as Root;
  const element = tree.children.find(
    (child) => child.type === "mdxJsxFlowElement",
  );
  if (element?.type !== "mdxJsxFlowElement")
    throw new Error(
      `No JSX element in ${source} — expected <Tag ${name}=…> on its own line`,
    );
  const attribute = element.attributes.find(
    (candidate): candidate is MdxJsxAttribute =>
      candidate.type === "mdxJsxAttribute" && candidate.name === name,
  );
  if (attribute === undefined)
    throw new Error(
      `No ${name} attribute in ${source} — expected <Tag ${name}=…>`,
    );
  return attribute.value;
}
