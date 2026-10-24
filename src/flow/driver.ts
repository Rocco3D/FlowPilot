import type {
  FlowBalance,
  Job,
  JobResult,
  JobStatus,
  MediaInfo,
  ModelInfo,
  ProjectInfo,
  SelftestReport,
  SessionStatus,
} from "../core/schemas.js";

/** What one job run produced, including what the user should know about it. */
export interface FlowJobResult {
  results: JobResult[];
  credits: number;
  /** Credits actually spent, from the balance before and after the job, when both are known. */
  spent?: number;
  balance?: number;
  /** Something the user should know about how the job ran, in words. */
  note?: string;
  /** The scene the job made or changed. */
  sceneId?: string;
  /** The model the job ran with, which can differ from the requested one. */
  modelUsed?: string;
  /** Set when a configured default model Flow no longer offers was swapped for its successor. */
  modelReplaced?: { from: string; to: string };
}

/** Everything the rest of the app needs from the Google Flow automation. */
export interface FlowDriver {
  /** Reports whether Chrome is running, reachable and signed in to Flow. */
  doctor(): Promise<SessionStatus>;
  /** Checks that the Flow UI still matches what the driver expects. */
  selftest(): Promise<SelftestReport>;
  /** Lists the models available to the signed-in account. */
  listModels(): Promise<ModelInfo[]>;
  /** Lists the projects on the Flow home, most recent first. */
  listProjects(): Promise<ProjectInfo[]>;
  /** Deletes a project, by id or exact name, and returns it. */
  deleteProject(ref: string): Promise<ProjectInfo>;
  /** Lists the media of a project (by id or name; the most recent one when left out). */
  listMedia(
    project?: string,
  ): Promise<{ project: { id: string; name: string }; media: MediaInfo[] }>;
  /** Lists the characters of a project (by id or name; the most recent one when left out). */
  listCharacters(
    project?: string,
  ): Promise<{ project: { id: string; name: string }; characters: { name: string }[] }>;
  /**
   * Runs one job to completion and returns the downloaded files, the credits spent and, when
   * Flow shows it, the account balance left afterwards. A download job only downloads a media already in Flow; a
   * character job creates or changes a character and downloads its images.
   */
  run(
    job: Job,
    onProgress?: (status: JobStatus) => void,
    /** Called right after the generation is submitted, with the credits actually spent. */
    onSpend?: (credits: number) => void,
  ): Promise<FlowJobResult>;
  /** Google Flow credits left on the account; while a job runs, the last value read. */
  balance?(): Promise<FlowBalance | undefined>;
  /** Releases the browser connection; with `closeBrowser` also quits the automation Chrome. */
  close(options?: { closeBrowser?: boolean }): Promise<void>;
}
