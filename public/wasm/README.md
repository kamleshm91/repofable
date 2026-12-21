# Parser WASM files

Served to the browser at `/wasm/*` and loaded by `src/lib/parser/init.ts`.

| File | Source |
|---|---|
| `web-tree-sitter.wasm` | copied from `node_modules/web-tree-sitter` (0.27.3). Must match the installed npm version. |
| `tree-sitter-javascript.wasm` | npm `tree-sitter-javascript@0.25.0` (covers JSX) |
| `tree-sitter-typescript.wasm`, `tree-sitter-tsx.wasm` | npm `tree-sitter-typescript@0.23.2` |
| `tree-sitter-python.wasm` | npm `tree-sitter-python@0.25.0` |

The grammar packages ship prebuilt `.wasm` files. They are committed rather than installed as
dependencies because installing the packages pulls in native builds we do not need.
To update: `npm pack <package>@<version>` into an empty directory, extract it, copy the `.wasm` file here,
update this table, and run `npm run test` (the parser fixture tests catch ABI mismatches).
