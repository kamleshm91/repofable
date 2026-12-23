"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pageOfLine, paginate } from "@/lib/code/book";
import { grammarFor, highlightLines, plainLines, type Token } from "@/lib/code/highlight";
import { splitLines } from "@/lib/code/inspect";
import { SYMBOL_KIND_LABEL, findSymbol, flattenSymbols, githubFileUrl, symbolCount } from "@/lib/code/inspect";
import { useInspection } from "@/lib/code/useInspection";
import { useWorldStore } from "@/store/world";
import type { RepoModel, SymbolNode } from "@/types";
import { reading } from "@/world/walk/state";
import { describeEntry, formatBytes, languageLabel, type TownEntry } from "@/world/townIndex";

/** Rows of code are this tall; the font is sized to fit about 13 px characters. */
const LINE_PX = 19;
/** Narrower than this, the book shows one page at a time. */
const TWO_PAGES = 900;
const INK = "#2b2620";
const PAPER = "#fbf5e6";

/** Captures the mouse for the game again. Browsers allow it only from a click or a key other than Esc; otherwise the next click does. */
function recapture() {
  const canvas = document.querySelector("canvas");
  if (!canvas?.requestPointerLock) return;
  try {
    void Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
  } catch {
    // Refused (no user gesture): the player's next click on the scene captures it.
  }
}

/**
 * A file opened as a book (D-109): full screen, two pages to a spread, with its source in the town's colours on paper. The first page is
 * the title and contents: the file, its size, and its functions and classes with the page each starts on, each a link to its page.
 * Pages break between lines (`paginate`), long lines wrap. Arrow keys, Page Up and Page Down turn the pages, Home and End go to the ends,
 * and Esc or the close button shuts the book. Opened from a room, it opens at that room's function, highlighted.
 */
export function BookReader({ repo, entry }: { repo: RepoModel; entry: TownEntry }) {
  const { state, retry } = useInspection({ repoId: repo.id, id: entry.id, path: entry.path, language: entry.language ?? "other" });
  const close = useWorldStore((s) => s.focusOn);
  // Opened while the game held the mouse: let it go, so the pointer can turn pages and Esc reaches the book rather than the browser
  // (with the pointer captured, the browser takes the first Esc to release it). Closing hands the mouse back where the browser allows.
  const hadMouse = useRef(false);
  useEffect(() => {
    reading.open = true;
    hadMouse.current = !!document.pointerLockElement;
    if (document.pointerLockElement) document.exitPointerLock();
    return () => {
      reading.open = false;
    };
  }, []);
  const shut = () => {
    if (hadMouse.current) recapture();
    close({ kind: "town" });
  };
  const info = describeEntry(entry);

  return (
    <div role="dialog" aria-modal="true" aria-label={`${entry.name}, opened as a book`} data-testid="code-panel" className="fixed inset-0 z-40 flex items-center justify-center bg-[#2a1f17]/80 p-2 backdrop-blur-sm md:p-6">
      {state.status === "ready" ? (
        <Book repo={repo} entry={entry} content={state.inspection.content} symbols={state.inspection.parse.symbols} loc={state.inspection.parse.loc} truncated={state.inspection.truncated} onClose={shut} />
      ) : (
        <div className="relative w-full max-w-md rounded-xl p-6 shadow-2xl" style={{ background: PAPER, color: INK }}>
          <CloseButton onClose={shut} />
          <h2 className="mb-2 font-serif text-2xl">{info.title}</h2>
          {state.status === "loading" ? (
            <p role="status" className="flex items-center gap-3 text-sm">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-amber-700 border-t-transparent" />
              Opening the book…
            </p>
          ) : (
            <div role="alert" className="space-y-3 text-sm">
              <p>{state.message}</p>
              <a className="text-emerald-800 underline" href={githubFileUrl(repo.source, entry.path)} target="_blank" rel="noopener noreferrer">
                Open on GitHub
              </a>
              {state.code !== "BINARY_FILE" && (
                <div>
                  <button type="button" onClick={retry} className="rounded-md bg-amber-800 px-3 py-1 text-white hover:bg-amber-900">
                    Try again
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Close the book" title="Close (Esc)" className="absolute right-3 top-2 z-10 rounded-full px-2.5 py-0.5 text-2xl leading-none text-[#5a4632] hover:bg-black/10">
      ×
    </button>
  );
}

interface BookProps {
  repo: RepoModel;
  entry: TownEntry;
  content: string;
  symbols: SymbolNode[];
  loc: number;
  truncated: boolean;
  onClose: () => void;
}

function Book({ repo, entry, content, symbols, loc, truncated, onClose }: BookProps) {
  const text = useMemo(() => splitLines(content), [content]);
  const plain = useMemo(() => plainLines(content), [content]);
  const [colored, setColored] = useState<Token[][] | null>(null);
  useEffect(() => {
    let live = true;
    void highlightLines(content, grammarFor(entry.language ?? "other", entry.ext)).then((l) => live && setColored(l));
    return () => {
      live = false;
    };
  }, [content, entry]);
  const lines = colored ?? plain;

  // The page's size in rows and columns, measured from a page as laid out.
  const measure = useRef<HTMLDivElement>(null);
  const charBox = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ rows: 30, cols: 70, two: true });
  const gutter = String(text.length).length + 1;
  useLayoutEffect(() => {
    const el = measure.current;
    const ch = charBox.current;
    if (!el || !ch) return;
    const update = () => {
      const chW = ch.getBoundingClientRect().width / 10 || 7.8;
      const rows = Math.max(8, Math.floor(el.clientHeight / LINE_PX));
      const cols = Math.max(20, Math.floor(el.clientWidth / chW) - gutter - 1);
      setFit((f) => (f.rows === rows && f.cols === cols && f.two === window.innerWidth >= TWO_PAGES ? f : { rows, cols, two: window.innerWidth >= TWO_PAGES }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [gutter]);
  const starts = useMemo(() => paginate(text, fit.cols, fit.rows), [text, fit.cols, fit.rows]);
  // Page 0 is the title and contents; code page k is page k + 1.
  const pages = starts.length + 1;

  const selectedId = useWorldStore((s) => s.selectedSymbolId);
  const selected = selectedId ? findSymbol(symbols, selectedId) : null;
  const range = selected && selected.name !== "(file)" ? { startLine: selected.startLine, endLine: selected.endLine } : null;
  const per = fit.two ? 2 : 1;
  // Where the reader is, kept as a source line (1-based; 0 is the title page) rather than a page, so a resize that moves the page
  // breaks keeps the same code in view. Opened from a room, it starts at that function.
  const [anchor, setAnchor] = useState(() => (range ? range.startLine : 0));
  const page = anchor === 0 ? 0 : pageOfLine(starts, anchor) + 1;
  const first = Math.floor(Math.min(page, pages - 1) / per) * per;
  const go = (p: number) => {
    const to = Math.max(0, Math.min(pages - 1, p));
    setAnchor(to === 0 ? 0 : starts[to - 1] + 1);
  };

  // While the book is open it takes the keyboard: the courier does not walk, and Esc shuts the book rather than climbing a level.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Nothing else hears a key while the book is open: not the courier, the pause menu, the map or the palette.
      e.stopImmediatePropagation();
      if (e.key === "Escape" || e.code === "KeyF" || e.code === "KeyQ") onClose();
      else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") go(first + per);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(first - per);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(pages - 1);
      else return;
      e.preventDefault();
    };
    // Key-ups are swallowed too, so the key that shut the book does not also act in the game as it is released.
    const swallow = (e: KeyboardEvent) => e.stopImmediatePropagation();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", swallow, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", swallow, true);
    };
  });

  const info = describeEntry(entry);
  const rows = useMemo(() => flattenSymbols(symbols).filter((r) => r.symbol.name !== "(file)"), [symbols]);
  const runningHead = (codePage: number) => {
    const line = starts[codePage] + 1;
    const inside = rows.filter((r) => r.symbol.startLine <= line && line <= r.symbol.endLine).pop();
    return inside ? inside.symbol.name : info.title;
  };

  const render = (p: number) => {
    if (p >= pages) return <Page key={p} side="blank" />;
    if (p === 0)
      return (
        <Page key={p} side="left" folio={null} head={null}>
          <div className="flex h-full flex-col overflow-auto pr-1">
            <p className="text-xs uppercase tracking-[0.25em] text-[#8a6d4b]">{languageLabel(entry.language ?? "other", entry.ext)}</p>
            <h2 className="mt-1 break-all font-serif text-3xl leading-tight md:text-4xl">{info.title}</h2>
            <p className="mt-1 break-all font-serif text-sm italic text-[#6b5640]">{entry.path}</p>
            <div className="my-3 h-px bg-[#d9c9a8]" />
            <p className="text-sm">
              {loc.toLocaleString("en-US")} lines of code · {formatBytes(entry.bytes)} · {symbolCount(symbols)} symbols · {pages - 1} pages
            </p>
            {truncated && <p className="mt-1 text-sm text-amber-800">The file is large: only its first part is bound in this book.</p>}
            <a className="mt-1 text-sm text-emerald-800 underline" href={githubFileUrl(repo.source, entry.path, range ?? undefined)} target="_blank" rel="noopener noreferrer">
              {range ? "Open these lines on GitHub" : "Open on GitHub"}
            </a>
            {rows.length > 0 && (
              <>
                <h3 className="mb-1 mt-4 font-serif text-lg">Contents</h3>
                <ol className="space-y-0.5 text-sm">
                  {rows.map(({ symbol, depth }) => {
                    const at = pageOfLine(starts, symbol.startLine) + 1;
                    return (
                      <li key={symbol.id} style={{ paddingLeft: depth * 14 }}>
                        <button type="button" onClick={() => go(at)} className={`flex w-full items-baseline gap-2 rounded px-1 text-left hover:bg-[#efe3c8] ${symbol.id === selectedId ? "bg-[#f3e2b3]" : ""}`}>
                          <span className="w-16 shrink-0 text-[10px] uppercase tracking-wide text-[#8a6d4b]">{SYMBOL_KIND_LABEL[symbol.symbolKind]}</span>
                          <span className="truncate font-medium">{symbol.name}</span>
                          <span className="mx-1 min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-[#bba783]" />
                          <span className="shrink-0 tabular-nums text-[#6b5640]">{at}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </Page>
      );
    const k = p - 1;
    const from = starts[k];
    const to = k + 1 < starts.length ? starts[k + 1] : text.length;
    return (
      <Page key={p} side={p % 2 === 1 || !fit.two ? "right" : "left"} folio={p} head={runningHead(k)}>
        <div className="font-mono text-[12.5px] text-[#24292e]" style={{ lineHeight: `${LINE_PX}px` }}>
          {lines.slice(from, to).map((tokens, j) => {
            const n = from + j + 1;
            const lit = range && n >= range.startLine && n <= range.endLine;
            return (
              <div key={n} data-line={n} className={`flex ${lit ? "bg-[#fbe7a1]/70" : ""}`}>
                <span aria-hidden="true" className="shrink-0 select-none pr-2 text-right text-[#b3a083]" style={{ width: `${gutter + 1}ch` }}>
                  {n}
                </span>
                <span className="min-w-0 whitespace-pre-wrap break-all">
                  {tokens.length === 0 || (tokens.length === 1 && tokens[0].text === "")
                    ? " "
                    : tokens.map((t, i) => (
                        <span key={i} style={{ color: t.color, fontWeight: t.bold ? 700 : undefined, fontStyle: t.italic ? "italic" : undefined }}>
                          {t.text}
                        </span>
                      ))}
                </span>
              </div>
            );
          })}
        </div>
      </Page>
    );
  };

  return (
    <div className="relative flex h-full max-h-[920px] w-full max-w-[1500px] flex-col" style={{ color: INK }}>
      {/* The book: a dark board under two pages, a shadow down the spine. */}
      <div className="relative flex min-h-0 flex-1 rounded-[14px] bg-[#6b3f24] p-2 shadow-[0_30px_80px_rgba(0,0,0,0.55)] md:p-3">
        <CloseButton onClose={onClose} />
        <div key={first} className="book-turn relative flex min-h-0 flex-1 overflow-hidden rounded-[8px]" style={{ background: PAPER }}>
          {render(first)}
          {fit.two && render(first + 1)}
          {fit.two && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 w-16 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(90,60,30,0.18)_45%,rgba(60,40,20,0.32)_50%,rgba(90,60,30,0.18)_55%,transparent)]" />}
        </div>
        {/* A page laid out but unseen, to measure how many rows and columns a page holds. */}
        <div aria-hidden="true" className="pointer-events-none invisible absolute inset-2 flex md:inset-3">
          <div className="flex flex-1 flex-col px-8 pb-10 pt-10">
            <div ref={measure} className="min-h-0 flex-1 font-mono text-[12.5px]">
              <span ref={charBox}>0000000000</span>
            </div>
          </div>
          {fit.two && <div className="flex-1" />}
        </div>
      </div>
      <nav aria-label="Pages" className="mt-2 flex items-center justify-center gap-3 text-sm text-[#f3e6cc]">
        <button type="button" onClick={() => go(first - per)} disabled={first === 0} className="rounded-full bg-black/30 px-4 py-1 hover:bg-black/45 disabled:opacity-40">
          ‹ Previous
        </button>
        <span className="tabular-nums" data-testid="book-pages">
          {first === 0 ? "Contents" : `Page ${first}`}
          {fit.two && first + 1 < pages ? ` – ${first + 1}` : ""} of {pages - 1}
        </span>
        <button type="button" onClick={() => go(first + per)} disabled={first + per >= pages} className="rounded-full bg-black/30 px-4 py-1 hover:bg-black/45 disabled:opacity-40">
          Next ›
        </button>
        <span className="hidden text-xs opacity-70 md:inline">← → turn · Esc or F closes</span>
      </nav>
    </div>
  );
}

function Page({ side, folio = null, head = null, children }: { side: "left" | "right" | "blank"; folio?: number | null; head?: string | null; children?: React.ReactNode }) {
  return (
    <section className={`relative flex min-w-0 flex-1 flex-col px-8 pb-10 pt-10 ${side === "left" ? "shadow-[inset_-12px_0_18px_-14px_rgba(80,50,20,0.35)]" : side === "right" ? "shadow-[inset_12px_0_18px_-14px_rgba(80,50,20,0.35)]" : ""}`}>
      {head && <p className="absolute left-8 right-8 top-3 truncate text-center font-serif text-xs italic text-[#8a6d4b]">{head}</p>}
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      {folio !== null && <p className="absolute bottom-3 left-0 right-0 text-center font-serif text-xs tabular-nums text-[#8a6d4b]">{folio}</p>}
    </section>
  );
}
