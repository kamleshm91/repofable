import type { Node } from "web-tree-sitter";
import { extractEcmaScript } from "./ecma";
import type { ExtractContext, Extracted } from "./types";

/** JavaScript and JSX. */
export const extractJavaScript = (root: Node, ctx: ExtractContext): Extracted => extractEcmaScript(root, ctx);
