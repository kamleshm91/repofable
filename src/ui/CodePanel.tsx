"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileCache, fetchFile } from "@/lib/client/fetchFile";
import { RepoLoadFailure, describeFailure } from "@/lib/client/fetchRepo";
import { highlightLines, grammarFor, plainLines, type Token } from "@/lib/code/highlight";
import { inspectFile, type Inspection } from "@/lib/code/inspection";
import { SYMBOL_KIND_LABEL, findSymbol, flattenSymbols, githubFileUrl, isLineInRange } from "@/lib/code/inspect";
import { useWorldStore } from "@/store/world";
import type { RepoModel, SymbolNode } from "@/types";
import { describeEntry, formatBytes, languageLabel, type TownEntry } from "@/world/townIndex";

/** Files already opened this session. A commit's files never change, so nothing here goes stale. */
const inspections = new FileCache<Inspection>();

/** Beyond this the page would crawl; the rest is one click away on GitHub. */
const MAX_RENDER_LINES = 10_000;

type LoadState = { status: "loading" } | { status: "error"; message: string; code: string } | { status: "ready"; inspection: Inspection };

export function CodePanel({ repo, entries }: { repo: RepoModel; entries: Map<string, TownEntry> }) {
  const focus = useWorldStore((s) => s.focus);
  const entry = focus.kind === "building" ? entries.get(focus.id) : undefined;
  if (!entry) return null;
  // Keyed by file, so opening another building starts with fresh state.
  return <PanelShell key={entry.id} repo={repo} entry={entry} />;
}

function PanelShell({ repo, entry }: { repo: RepoModel; entry: TownEntry }) {
  const goUp = useWorldStore((s) => s.goUp);
  const info = describeEntry(entry);
  return (
    <aside
      aria-label={`Source of ${entry.name}`}
      data-testid="code-panel"
      className="fixed inset-0 z-30 flex flex-col bg-white shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:w-[min(540px,48vw)]"
    >
      <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-slate-900">{info.title}</h2>
          {info.subtitle && <p className="break-all text-xs text-slate-500">{info.subtitle}</p>}
        </div>
        <button type="button" onClick={goUp} aria-label="Close panel" title="Close (Esc)" className="rounded-md px-2 py-1 text-xl leading-none text-slate-600 hover:bg-slate-100">
          ×
        </button>
      </header>
      {entry.kind === "collection" ? <CollectionInfo entry={entry} /> : <FileView repo={repo} entry={entry} />}
    </aside>
  );
}

function CollectionInfo({ entry }: { entry: TownEntry }) {
  return (
    <div className="p-4 text-sm text-slate-700">
      {describeEntry(entry).lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
      <p className="mt-2 text-slate-500">These files are grouped so the town stays readable. Open the folder on GitHub to see them.</p>
    </div>
  );
}

function FileView({ repo, entry }: { repo: RepoModel; entry: TownEntry }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const selectedId = useWorldStore((s) => s.selectedSymbolId);
  const selectSymbol = useWorldStore((s) => s.selectSymbol);

  useEffect(() => {
    let cancelled = false;
    const language = entry.language ?? "other";
    inspections
      .get(entry.id, () => inspectFile(repo.id, { id: entry.id, path: entry.path, language }, { fetchFile: (id, path) => fetchFile(id, path) }))
      .then(
        (inspection) => {
          if (!cancelled) setState({ status: "ready", inspection });
        },
        (e: unknown) => {
          if (cancelled) return;
          const failure = e instanceof RepoLoadFailure ? e : null;
          setState({ status: "error", code: failure?.code ?? "INTERNAL", message: failure ? describeFailure(failure) : "Could not open this file." });
        },
      );
    return () => {
      cancelled = true;
    };
  }, [repo.id, entry, attempt]);

  if (state.status === "loading") {
    return (
      <div role="status" className="flex flex-1 items-center justify-center gap-3 text-sm text-slate-600">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        Loading source…
      </div>
    );
  }
  if (state.status === "error") {
    const binary = state.code === "BINARY_FILE";
    return (
      <div role={binary ? "note" : "alert"} className="space-y-3 p-4 text-sm text-slate-700">
        <p>{state.message}</p>
        <a className="text-emerald-700 underline" href={githubFileUrl(repo.source, entry.path)} target="_blank" rel="noopener noreferrer">
          Open on GitHub
        </a>
        {!binary && (
          <div>
            <button
              type="button"
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((a) => a + 1);
              }}
              className="rounded-md bg-emerald-600 px-3 py-1 text-white hover:bg-emerald-700"
            >
              Try again
            </button>
          </div>
        )}
      </div>
    );
  }

  const { inspection } = state;
  const selected = selectedId ? findSymbol(inspection.parse.symbols, selectedId) : null;
  return (
    <>
      <Meta repo={repo} entry={entry} inspection={inspection} selected={selected} />
      <SymbolList symbols={inspection.parse.symbols} selectedId={selectedId} onSelect={selectSymbol} />
      <CodeView entry={entry} content={inspection.content} range={selected ? { startLine: selected.startLine, endLine: selected.endLine } : null} />
    </>
  );
}

function Meta({ repo, entry, inspection, selected }: { repo: RepoModel; entry: TownEntry; inspection: Inspection; selected: SymbolNode | null }) {
  const { parse } = inspection;
  const notes: string[] = [];
  if (inspection.truncated) notes.push("The file is large: only the first part is shown. See the rest on GitHub.");
  if (parse.parseStatus === "unsupported") notes.push("Symbols are available for JavaScript, TypeScript and Python files.");
  if (parse.parseStatus === "failed") notes.push("This file could not be parsed. It is shown as a single block.");
  if (parse.parseStatus === "skipped_large") notes.push("Too large to parse for symbols.");
  if (parse.syntaxErrors) notes.push("The file has syntax errors; some symbols may be missing.");
  const range = selected ? { startLine: selected.startLine, endLine: selected.endLine } : undefined;
  return (
    <div className="space-y-1 border-b border-slate-200 px-4 py-2 text-xs text-slate-600">
      <div data-testid="meta">
        {languageLabel(entry.language ?? "other", entry.ext)} · {parse.loc.toLocaleString("en-US")} lines of code · {formatBytes(entry.bytes)} · {countSymbols(parse.symbols)} symbols
      </div>
      {selected && <SymbolDetail symbol={selected} />}
      {notes.map((n) => (
        <p key={n} role="note" className="text-amber-800">
          {n}
        </p>
      ))}
      <a className="text-emerald-700 underline" href={githubFileUrl(repo.source, entry.path, range)} target="_blank" rel="noopener noreferrer">
        {range ? "Open these lines on GitHub" : "Open on GitHub"}
      </a>
    </div>
  );
}

function countSymbols(symbols: readonly SymbolNode[]): number {
  return symbols.filter((s) => s.name !== "(file)").length + symbols.reduce((n, s) => n + countSymbols(s.children ?? []), 0);
}

function SymbolDetail({ symbol }: { symbol: SymbolNode }) {
  return (
    <div data-testid="symbol-detail" className="my-1 rounded-lg bg-emerald-50 p-2 text-slate-800">
      <div className="font-semibold">
        {symbol.name === "(file)" ? "Whole file" : symbol.name} <span className="font-normal text-slate-500">· {SYMBOL_KIND_LABEL[symbol.symbolKind]} · lines {symbol.startLine}–{symbol.endLine}</span>
      </div>
      {symbol.signature && <code className="block break-all font-mono text-[11px]">{symbol.signature}</code>}
      {symbol.params && symbol.params.length > 0 && <div>Parameters: {symbol.params.join(", ")}</div>}
      {symbol.doc && <p className="mt-1 whitespace-pre-wrap text-slate-600">{symbol.doc}</p>}
    </div>
  );
}

function SymbolList({ symbols, selectedId, onSelect }: { symbols: SymbolNode[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const rows = useMemo(() => flattenSymbols(symbols), [symbols]);
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Symbols" data-testid="symbol-list" className="max-h-44 overflow-auto border-b border-slate-200 py-1 text-sm">
      {rows.map(({ symbol, depth }) => (
        <li key={symbol.id}>
          <button
            type="button"
            aria-pressed={symbol.id === selectedId}
            onClick={() => onSelect(symbol.id === selectedId ? null : symbol.id)}
            style={{ paddingLeft: 16 + depth * 14 }}
            className={`flex w-full items-baseline gap-2 py-0.5 pr-4 text-left hover:bg-slate-50 ${symbol.id === selectedId ? "bg-emerald-100" : ""}`}
          >
            <span className="w-16 shrink-0 text-[10px] uppercase tracking-wide text-slate-400">{SYMBOL_KIND_LABEL[symbol.symbolKind]}</span>
            <span className="truncate font-medium text-slate-900">{symbol.name === "(file)" ? "Whole file" : symbol.name}</span>
            <span className="ml-auto shrink-0 text-xs text-slate-400">
              {symbol.startLine}–{symbol.endLine}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function CodeView({ entry, content, range }: { entry: TownEntry; content: string; range: { startLine: number; endLine: number } | null }) {
  const plain = useMemo(() => plainLines(content), [content]);
  const [highlighted, setHighlighted] = useState<Token[][] | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    // Plain text shows at once; colors replace it when the highlighter is ready.
    void highlightLines(content, grammarFor(entry.language ?? "other", entry.ext)).then((lines) => {
      if (!cancelled) setHighlighted(lines);
    });
    return () => {
      cancelled = true;
    };
  }, [content, entry]);

  const startLine = range?.startLine;
  useEffect(() => {
    const box = scroller.current;
    if (!box || startLine === undefined) return;
    const row = box.querySelector<HTMLElement>(`[data-line="${startLine}"]`);
    if (row) box.scrollTo({ top: Math.max(0, row.offsetTop - 24), behavior: "smooth" });
  }, [startLine]);

  const lines = highlighted ?? plain;
  const shown = lines.length > MAX_RENDER_LINES ? lines.slice(0, MAX_RENDER_LINES) : lines;
  const gutter = String(shown.length).length;
  return (
    <div ref={scroller} data-testid="code" className="relative min-h-0 flex-1 overflow-auto bg-slate-50 font-mono text-xs leading-5">
      <div className="min-w-max py-2">
        {shown.map((tokens, i) => {
          const n = i + 1;
          const active = isLineInRange(n, range);
          return (
            <div key={n} data-line={n} data-active={active || undefined} className={`flex whitespace-pre ${active ? "bg-yellow-100" : ""}`}>
              <span aria-hidden="true" className="sticky left-0 select-none bg-inherit pl-3 pr-3 text-right text-slate-400" style={{ minWidth: `${gutter + 2}ch` }}>
                {n}
              </span>
              <span>
                {tokens.length === 0 || (tokens.length === 1 && tokens[0].text === "")
                  ? " "
                  : tokens.map((t, j) => (
                      <span key={j} style={{ color: t.color, fontWeight: t.bold ? 700 : undefined, fontStyle: t.italic ? "italic" : undefined }}>
                        {t.text}
                      </span>
                    ))}
              </span>
            </div>
          );
        })}
        {lines.length > MAX_RENDER_LINES && <p className="px-4 py-2 text-amber-800">Showing the first {MAX_RENDER_LINES.toLocaleString("en-US")} lines.</p>}
      </div>
    </div>
  );
}
