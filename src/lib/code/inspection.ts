import { parseFile, type ParseResult } from "@/lib/parser";
import type { FileResponse, Language } from "@/types";

export interface Inspection {
  content: string;
  /** True when the server cut the file at its size cap. Line ranges past the cut do not exist here. */
  truncated: boolean;
  parse: ParseResult;
}

export interface InspectDeps {
  fetchFile: (repoId: string, path: string) => Promise<FileResponse>;
  parse?: typeof parseFile;
}

/**
 * Loads a file and parses it. Parsing happens only here, when someone opens a building
 * (D-019): the town is laid out from the file tree alone, so layout never depends on parse results.
 */
export async function inspectFile(repoId: string, file: { id: string; path: string; language: Language }, deps: InspectDeps): Promise<Inspection> {
  const response = await deps.fetchFile(repoId, file.path);
  const parse = await (deps.parse ?? parseFile)(file.language, response.content, { fileId: file.id });
  return { content: response.content, truncated: response.truncated, parse };
}
