export interface TarEntry {
  /** Path inside the archive with GitHub's top-level folder (`owner-repo-sha/`) removed. */
  path: string;
  size: number;
  /** The file's bytes, or null when it is larger than the limit (the stream is still consumed). */
  data: Uint8Array | null;
}

const BLOCK = 512;
const decoder = new TextDecoder();

function cstring(bytes: Uint8Array, start: number, length: number): string {
  let end = start;
  const stop = start + length;
  while (end < stop && bytes[end] !== 0) end++;
  return decoder.decode(bytes.subarray(start, end));
}

function octal(bytes: Uint8Array, start: number, length: number): number {
  const text = cstring(bytes, start, length).trim();
  return text === "" ? 0 : parseInt(text, 8);
}

/** Pax extended headers are `len key=value\n` records; only `path` matters here. */
function paxPath(data: Uint8Array): string | null {
  const text = decoder.decode(data);
  const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text);
  return m ? m[1] : null;
}

/** Collects exactly `n` bytes (or all remaining ones) from a stream of chunks. */
class Reader {
  private chunks: Uint8Array[] = [];
  private buffered = 0;
  private done = false;
  private iterator: AsyncIterator<Uint8Array>;
  constructor(source: AsyncIterable<Uint8Array>) {
    this.iterator = source[Symbol.asyncIterator]();
  }
  private async fill(n: number) {
    while (this.buffered < n && !this.done) {
      const { value, done } = await this.iterator.next();
      if (done) this.done = true;
      else if (value.length > 0) {
        this.chunks.push(value);
        this.buffered += value.length;
      }
    }
  }
  /** Up to `n` bytes; fewer only at the end of the stream. */
  async take(n: number): Promise<Uint8Array> {
    await this.fill(n);
    const size = Math.min(n, this.buffered);
    const out = new Uint8Array(size);
    let at = 0;
    while (at < size) {
      const head = this.chunks[0];
      const need = size - at;
      if (head.length <= need) {
        out.set(head, at);
        at += head.length;
        this.chunks.shift();
      } else {
        out.set(head.subarray(0, need), at);
        this.chunks[0] = head.subarray(need);
        at += need;
      }
    }
    this.buffered -= size;
    return out;
  }
  /** Drops `n` bytes without keeping them, so a huge file never sits in memory. */
  async skip(n: number): Promise<void> {
    let left = n;
    while (left > 0) {
      const got = await this.take(Math.min(left, 1 << 20));
      if (got.length === 0) return;
      left -= got.length;
    }
  }
}

/**
 * Streams the regular files of a (decompressed) tar archive. Handles ustar prefixes, pax `path` records and GNU
 * long names, which GitHub tarballs use for deep paths. Files over `maxBytes` are reported with `data: null`.
 */
export async function* readTar(source: AsyncIterable<Uint8Array>, maxBytes: number): AsyncGenerator<TarEntry> {
  const reader = new Reader(source);
  let longName: string | null = null;
  for (;;) {
    const header = await reader.take(BLOCK);
    if (header.length < BLOCK || header.every((b) => b === 0)) return;
    const size = octal(header, 124, 12);
    const type = String.fromCharCode(header[156] || 48);
    const padded = Math.ceil(size / BLOCK) * BLOCK;

    if (type === "L" || type === "x" || type === "g") {
      const meta = await reader.take(padded);
      const body = meta.subarray(0, size);
      if (type === "L") longName = cstring(body, 0, body.length);
      else if (type === "x") longName = paxPath(body) ?? longName;
      continue;
    }

    const prefix = cstring(header, 345, 155);
    const name = cstring(header, 0, 100);
    const full = longName ?? (prefix ? `${prefix}/${name}` : name);
    longName = null;

    if (type !== "0" && type !== "\0") {
      await reader.skip(padded); // directories, symlinks and the like
      continue;
    }
    const slash = full.indexOf("/");
    const path = slash === -1 ? full : full.slice(slash + 1);
    if (size > maxBytes) {
      await reader.skip(padded);
      yield { path, size, data: null };
    } else {
      const block = await reader.take(padded);
      yield { path, size, data: block.subarray(0, size) };
    }
  }
}
