"use client";

import { useState } from "react";
import { FEEDBACK_URL } from "./config";
import { useBranches } from "./useBranches";

const EXAMPLES = [
  { url: "https://github.com/octocat/Hello-World", name: "octocat/Hello-World", note: "A tiny town: a good first look" },
  { url: "https://github.com/pallets/flask", name: "pallets/flask", note: "Python web framework, about 230 files" },
  { url: "https://github.com/vuejs/core", name: "vuejs/core", note: "TypeScript monorepo, a big city" },
];

const LEGEND = [
  ["Folders", "become districts, with streets between them"],
  ["Files", "become houses; bigger files are bigger houses"],
  ["Classes", "become floors inside a house"],
  ["Functions", "become rooms on those floors, with the real code one click away"],
  ["Roofs", "show the language: yellow JavaScript, blue TypeScript, purple TSX, teal Python"],
];

interface LandingProps {
  initialUrl: string;
  initialRef?: string;
  error: string | null;
  onSubmit: (url: string, ref?: string) => void;
}

export function Landing({ initialUrl, initialRef = "", error, onSubmit }: LandingProps) {
  const [url, setUrl] = useState(initialUrl);
  const [ref, setRef] = useState(initialRef);
  const branches = useBranches(url);
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-gradient-to-b from-sky-200 to-emerald-100 px-6 py-16">
      <h1 className="text-5xl font-bold tracking-tight text-slate-900">RepoFable</h1>
      <p className="mt-3 max-w-xl text-center text-lg text-slate-700">Paste a public GitHub repository and walk through it as a little cartoon town.</p>
      <form
        className="mt-8 flex w-full max-w-2xl flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(url.trim(), ref.trim() || undefined);
        }}
      >
        <label htmlFor="repo-url" className="sr-only">
          GitHub repository URL
        </label>
        <input
          id="repo-url"
          name="url"
          type="text"
          inputMode="url"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://github.com/owner/repo"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "repo-error" : undefined}
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-300"
        />
        <label htmlFor="repo-ref" className="sr-only">
          Branch, tag or commit
        </label>
        <input
          id="repo-ref"
          name="ref"
          type="text"
          list="repo-branches"
          autoComplete="off"
          spellCheck={false}
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          placeholder={branches ? `branch (default: ${branches.defaultBranch})` : "branch (optional)"}
          className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-base shadow-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-300 sm:w-56"
        />
        <datalist id="repo-branches">{branches?.branches.map((b) => <option key={b} value={b} />)}</datalist>
        <button type="submit" className="rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white shadow hover:bg-emerald-800">
          Build town
        </button>
      </form>
      {error && (
        <p id="repo-error" role="alert" className="mt-4 max-w-2xl rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800 shadow-sm">
          {error}
        </p>
      )}
      <section aria-label="Example repositories" className="mt-8 grid w-full max-w-2xl gap-3 sm:grid-cols-3">
        {EXAMPLES.map((example) => (
          <button
            key={example.url}
            type="button"
            onClick={() => {
              setUrl(example.url);
              onSubmit(example.url);
            }}
            className="rounded-xl bg-white/75 p-3 text-left shadow-sm transition hover:bg-white hover:shadow"
          >
            <span className="block text-sm font-semibold text-slate-900">{example.name}</span>
            <span className="block text-xs text-slate-600">{example.note}</span>
          </button>
        ))}
      </section>
      <section aria-labelledby="legend-title" className="mt-10 w-full max-w-2xl rounded-2xl bg-white/60 p-5">
        <h2 id="legend-title" className="text-base font-semibold text-slate-900">
          How to read the town
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {LEGEND.map(([term, what]) => (
            <div key={term}>
              <dt className="inline font-semibold text-slate-800">{term} </dt>
              <dd className="inline text-slate-600">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-slate-500">Everything you see is drawn from the repository itself. Public repositories only; nothing is stored beyond a cache of what GitHub returns.</p>
      </section>
      <footer className="mt-8 text-xs text-slate-500">
        {FEEDBACK_URL && (
          <a href={FEEDBACK_URL} target="_blank" rel="noreferrer" className="underline">
            Send feedback
          </a>
        )}
      </footer>
    </div>
  );
}
