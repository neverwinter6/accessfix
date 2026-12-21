// Adds data-src="file:line" to every DOM element written in JSX (dev server only),
// so the agent can map a problem found in the browser back to the source code.
import { relative } from "node:path";
import { parse } from "@babel/parser";
import MagicString from "magic-string";

export function addDataSrc(code: string, file: string) {
  const ast = parse(code, { sourceType: "module", plugins: ["jsx", "typescript"] });
  const output = new MagicString(code);

  const visit = (node: any) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    // Lowercase names are DOM elements; capitalized ones are React components.
    if (node.type === "JSXOpeningElement" && node.name.type === "JSXIdentifier" && /^[a-z]/.test(node.name.name)) {
      output.appendLeft(node.name.end, ` data-src="${file}:${node.loc.start.line}"`);
    }
    Object.values(node).forEach(visit);
  };
  visit(ast.program);

  return { code: output.toString(), map: output.generateMap({ hires: true }) };
}

export default function dataSrc() {
  let root = process.cwd();
  return {
    name: "data-src",
    enforce: "pre" as const,
    apply: "serve" as const,
    configResolved(config: { root: string }) {
      root = config.root;
    },
    transform(code: string, id: string) {
      const path = id.split("?")[0];
      if (!/\.[jt]sx$/.test(path) || path.includes("node_modules")) return null;
      return addDataSrc(code, relative(root, path));
    },
  };
}
