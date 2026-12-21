export interface Job {
  /** Same id replaces an older queued job (a chunk that changed level again before its turn). */
  id: string | number;
  /** Lower runs first. */
  priority: number;
  run: () => void;
}

/**
 * Runs queued work inside a strict time budget per frame. At least one job runs per call when any is waiting, so
 * a single job longer than the budget still makes progress (keep jobs small to avoid frame spikes).
 */
export class TimeSlicer {
  private jobs: Job[] = [];

  constructor(private readonly now: () => number = () => performance.now()) {}

  get pending(): number {
    return this.jobs.length;
  }

  enqueue(job: Job): void {
    this.cancel(job.id);
    // Binary insertion keeps the queue sorted; equal priorities stay first in, first out.
    let lo = 0;
    let hi = this.jobs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.jobs[mid].priority <= job.priority) lo = mid + 1;
      else hi = mid;
    }
    this.jobs.splice(lo, 0, job);
  }

  cancel(id: Job["id"]): boolean {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i < 0) return false;
    this.jobs.splice(i, 1);
    return true;
  }

  /** Returns how many jobs ran and how long they took in ms. */
  runFrame(budgetMs: number): { ran: number; ms: number } {
    const start = this.now();
    let ran = 0;
    while (this.jobs.length > 0) {
      const job = this.jobs.shift()!;
      job.run();
      ran++;
      if (this.now() - start >= budgetMs) break;
    }
    return { ran, ms: this.now() - start };
  }
}
