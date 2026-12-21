import type { Node } from "web-tree-sitter";
import { extractEcmaScript } from "./ecma";
import type { ExtractContext, Extracted } from "./types";

/** TypeScript and TSX. The grammars differ, the extracted shapes do not. */
export const extractTypeScript = (root: Node, ctx: ExtractContext): Extracted => extractEcmaScript(root, ctx);
