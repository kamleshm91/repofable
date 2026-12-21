"use client";

import { useState } from "react";
import { useBranches } from "./useBranches";

const EXAMPLES = ["https://github.com/octocat/Hello-World", "https://github.com/pallets/flask", "https://github.com/vuejs/core"];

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
        <button type="submit" className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white shadow hover:bg-emerald-700">
          Build town
        </button>
      </form>
      {error && (
        <p id="repo-error" role="alert" className="mt-4 max-w-2xl rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800 shadow-sm">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm text-slate-700">
        <span>Try:</span>
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => {
              setUrl(example);
              onSubmit(example);
            }}
            className="rounded-full bg-white/70 px-3 py-1 hover:bg-white"
          >
            {example.replace("https://github.com/", "")}
          </button>
        ))}
      </div>
    </div>
  );
}
