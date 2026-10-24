import { EventEmitter } from "node:events";
import { t } from "../i18n/index.js";
import type { FlowDriver } from "../flow/driver.js";
import { FlowPilotError } from "./errors.js";
import type { JobStore } from "./jobs.js";
import type { Logger } from "./logger.js";
import type { Job, JobError, JobStatus, QueueRequest } from "./schemas.js";

export const TERMINAL: JobStatus[] = ["done", "failed", "cancelled", "interrupted"];

export class JobQueue extends EventEmitter {
  private processing: Promise<void> | undefined;
  private stopped = false;
  private busy = false;
  private tasks: (() => Promise<void>)[] = [];

  constructor(
    private readonly driver: FlowDriver,
    private readonly store: JobStore,
    private readonly logger?: Logger,
    /**
     * Called when a job ran with a successor of the configured default model, so the configuration can be
     * corrected once. Returns true when it actually wrote the file: the note on the job must not claim a change
     * that did not happen.
     */
    private readonly onModelReplaced?: (job: Job, from: string, to: string) => boolean | void,
  ) {
    super();
    store.recoverInterrupted();
    this.schedule();
  }

  enqueue(request: QueueRequest): Job {
    const job = this.store.create(request);
    this.emit("job", job);
    this.schedule();
    return job;
  }

  cancel(id: string): Job {
    const job = this.store.get(id);
    if (!job) throw new FlowPilotError("job_not_found", "core.jobs.notFound", { id });
    if (job.status !== "queued") {
      throw new FlowPilotError("job_not_cancellable", "core.queue.notCancellable", {
        id,
        status: job.status,
      });
    }
    return this.change(id, { status: "cancelled", finishedAt: new Date().toISOString() });
  }

  /** Queues a failed job again as a new job with the same request; it spends credits like any other job. */
  retry(id: string): Job {
    const failed = this.store.get(id);
    if (!failed) throw new FlowPilotError("job_not_found", "core.jobs.notFound", { id });
    if (failed.status !== "failed") {
      throw new FlowPilotError("job_not_retryable", "core.queue.notRetryable", {
        id,
        status: failed.status,
      });
    }
    const job = this.store.create(failed.request, id);
    this.emit("job", job);
    this.schedule();
    return job;
  }

  waitFor(id: string): Promise<Job> {
    const current = this.store.get(id);
    if (!current) {
      return Promise.reject(new FlowPilotError("job_not_found", "core.jobs.notFound", { id }));
    }
    if (TERMINAL.includes(current.status)) return Promise.resolve(current);
    return new Promise((resolve) => {
      const listener = (job: Job) => {
        if (job.id === id && TERMINAL.includes(job.status)) {
          this.off("job", listener);
          resolve(job);
        }
      };
      this.on("job", listener);
    });
  }

  /**
   * Runs `fn` on the Flow page as soon as no job is using it, ahead of the jobs still queued. `queued` tells whether
   * it had to wait for a running job.
   */
  async exclusive<T>(fn: () => Promise<T>): Promise<{ value: T; queued: boolean }> {
    const queued = this.busy;
    const value = await new Promise<T>((resolve, reject) => {
      this.tasks.push(() => fn().then(resolve, reject));
      this.schedule();
    });
    return { value, queued };
  }

  /** Stops taking new jobs; resolves once the current one has finished. */
  async stop(): Promise<void> {
    this.stopped = true;
    await this.processing;
  }

  private change(id: string, patch: Partial<Job>): Job {
    const job = this.store.update(id, patch);
    this.emit("job", job);
    return job;
  }

  private schedule(): void {
    if (this.processing || this.stopped) return;
    this.processing = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.loop())
      .finally(() => {
        this.processing = undefined;
      });
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      const task = this.tasks.shift();
      if (task) {
        await task();
        continue;
      }
      const next = this.store
        .list()
        .reverse()
        .find((j) => j.status === "queued");
      if (!next) return;
      this.busy = true;
      try {
        await this.runJob(next);
      } finally {
        this.busy = false;
      }
    }
  }

  private async runJob(queued: Job): Promise<void> {
    const job = this.change(queued.id, {
      status: "running",
      startedAt: new Date().toISOString(),
    });
    try {
      const run = await this.driver.run(
        job,
        (status) => {
          this.change(job.id, { status });
        },
        (spent) => {
          this.change(job.id, { credits: spent });
        },
      );
      const { results, credits, balance, modelUsed, modelReplaced } = run;
      if (modelReplaced) {
        // Tell the user what changed, and let whoever set the configuration fix it once and for all.
        const updated = this.onModelReplaced?.(job, modelReplaced.from, modelReplaced.to) === true;
        const note = updated
          ? t("core.queue.modelReplacedConfigUpdated", modelReplaced)
          : t("core.queue.modelReplaced", modelReplaced);
        this.logger?.warn("configured model replaced", { id: job.id, ...modelReplaced });
        this.change(job.id, { note });
      }
      if (run.note) {
        const current = this.store.get(job.id)?.note;
        this.change(job.id, { note: current ? `${current} ${run.note}` : run.note });
      }
      this.change(job.id, {
        status: "done",
        results,
        credits,
        ...(run.spent !== undefined ? { spent: run.spent } : {}),
        ...(run.sceneId !== undefined ? { sceneId: run.sceneId } : {}),
        ...(modelUsed !== undefined ? { modelUsed } : {}),
        ...(balance !== undefined ? { balance } : {}),
        finishedAt: new Date().toISOString(),
      });
    } catch (err) {
      let error: JobError;
      if (err instanceof FlowPilotError) {
        error = { code: err.code, message: err.message };
        this.logger?.error("job failed", { id: job.id, code: err.code, message: err.message });
      } else {
        const original = err instanceof Error ? err.message : String(err);
        this.logger?.error("job failed", {
          id: job.id,
          error: err instanceof Error ? (err.stack ?? err.message) : original,
        });
        error = {
          code: "internal",
          message: t("core.error.internal"),
          detail: (original.split("\n")[0] ?? "").slice(0, 300),
        };
      }
      this.change(job.id, { status: "failed", error, finishedAt: new Date().toISOString() });
    }
  }
}
