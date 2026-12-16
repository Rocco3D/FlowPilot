import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readServiceInfo, startService, type RunningService } from "../../src/core/service.js";
import type { Job, JobResult } from "../../src/core/schemas.js";
import { FlowPilotError } from "../../src/core/errors.js";
import type { SessionStatus } from "../../src/core/schemas.js";
import { FakeDriver } from "../fakes/fake-driver.js";
import { setLocale } from "../../src/i18n/index.js";

/** Like the fake driver, but writes a real file for each result. */
class FileDriver extends FakeDriver {
  doctorError: Error | undefined;

  override doctor(): Promise<SessionStatus> {
    return this.doctorError ? Promise.reject(this.doctorError) : super.doctor();
  }

  override run(job: Job): Promise<{ results: JobResult[]; credits: number }> {
    // A scene job has no output folder; the jobs of these tests all have one.
    const { outDir } = job.request as { outDir: string };
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${job.id}.png`);
    fs.writeFileSync(file, "png-bytes");
    return Promise.resolve({ results: [{ path: file, type: "image" }], credits: 0 });
  }
}

let dir: string;
let service: RunningService;
let driver: FileDriver;
let token: string;
const imageJob = { type: "image", prompt: "a cat" };
const videoJob = { type: "video", prompt: "a cat walking" };

beforeEach(async () => {
  setLocale("en");
  dir = path.resolve(
    import.meta.dirname,
    "../../temp/tests",
    `http-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const configDir = path.join(dir, "config");
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(
    path.join(configDir, "config.json"),
    JSON.stringify({ outputDir: path.join(dir, "out") }),
  );
  driver = new FileDriver();
  service = await startService({
    driver,
    configDir,
    dataDir: path.join(dir, "data"),
    port: 0,
  });
  token = fs.readFileSync(path.join(configDir, "token"), "utf8");
});

afterEach(async () => {
  await service.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

function call(method: string, route: string, body?: unknown, auth: string | null = token) {
  return fetch(service.url + route, {
    method,
    headers: auth === null ? {} : { authorization: `Bearer ${auth}` },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** fetch cannot override the Host header, so the raw client is used for that check. */
function raw(
  method: string,
  route: string,
  host: string,
  auth: string | null = token,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: service.port,
        path: route,
        method,
        headers: { host, ...(auth === null ? {} : { authorization: `Bearer ${auth}` }) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function createDone(): Promise<Job> {
  const created = (await (await call("POST", "/jobs", imageJob)).json()) as Job;
  for (let i = 0; i < 100; i++) {
    const job = (await (await call("GET", `/jobs/${created.id}`)).json()) as Job;
    if (job.status === "done") return job;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("job did not finish");
}

describe("auth", () => {
  it("serves health without a token", async () => {
    const res = await call("GET", "/health", undefined, null);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toMatchObject({ ok: true, version: expect.any(String) });
  });

  it("rejects a missing or wrong token", async () => {
    for (const auth of [null, "wrong"]) {
      const res = await call("GET", "/jobs", undefined, auth);
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: { code: "unauthorized" } });
    }
  });

  it("creates the token file with 64 hex chars", () => {
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("host header", () => {
  it("rejects a foreign Host on the public route and with a valid token", async () => {
    for (const route of ["/health", "/jobs"]) {
      const res = await raw("GET", route, "evil.example");
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ error: { code: "bad_host" } });
    }
  });

  it("rejects a foreign Host without a token as 403, not 401", async () => {
    const res = await raw("GET", "/jobs", "evil.example", null);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: { code: "bad_host" } });
  });

  it("accepts 127.0.0.1 and localhost on the service port", async () => {
    for (const host of [`127.0.0.1:${service.port}`, `localhost:${service.port}`]) {
      expect((await raw("GET", "/health", host, null)).status).toBe(200);
      expect((await raw("GET", "/jobs", host)).status).toBe(200);
    }
  });
});

describe("configured defaults", () => {
  it("fills the default model and outputs the request leaves out", async () => {
    await call("PUT", "/config/defaultImageModel", { value: "fake-image" });
    await call("PUT", "/config/defaultVideoModel", { value: "fake-video" });
    await call("PUT", "/config/outputs", { value: "2" });

    const image = (await (await call("POST", "/jobs", imageJob)).json()) as Job;
    expect(image.request).toMatchObject({ model: "fake-image", outputs: 2, modelFromConfig: true });
    const video = (await (await call("POST", "/jobs", videoJob)).json()) as Job;
    expect(video.request).toMatchObject({ model: "fake-video", outputs: 2, modelFromConfig: true });
  });

  it("never marks a model the request names as configured, even when it equals the default", async () => {
    await call("PUT", "/config/defaultImageModel", { value: "fake-image" });

    const created = (await (
      await call("POST", "/jobs", { ...imageJob, model: "fake-image", modelFromConfig: true })
    ).json()) as Job;
    expect(created.request).toMatchObject({ model: "fake-image", modelFromConfig: false });
  });

  it("keeps what the request asks for", async () => {
    await call("PUT", "/config/defaultImageModel", { value: "fake-image" });
    await call("PUT", "/config/outputs", { value: "2" });

    const created = (await (
      await call("POST", "/jobs", { ...imageJob, model: "explicit", outputs: 3 })
    ).json()) as Job;
    expect(created.request).toMatchObject({ model: "explicit", outputs: 3 });
  });
});

describe("jobs", () => {
  it("creates a job, runs it and lists it", async () => {
    const res = await call("POST", "/jobs", imageJob);
    expect(res.status).toBe(201);
    const created = (await res.json()) as Job;
    expect(created.request).toMatchObject({ outputs: 1 });
    expect((created.request as { outDir?: string }).outDir).toBe(path.join(dir, "out"));
    const done = await createDone();
    expect(done.results).toHaveLength(1);
    const list = (await (await call("GET", "/jobs")).json()) as Job[];
    expect(list.map((j) => j.id)).toContain(created.id);
    expect(list[0]!.id >= list[list.length - 1]!.id).toBe(true);
  });

  it("returns 409 when cancelling a finished job", async () => {
    const done = await createDone();
    const res = await call("DELETE", `/jobs/${done.id}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "job_not_cancellable" } });
  });

  it("returns 400 on validation errors and bad JSON", async () => {
    for (const body of [{ type: "image" }, { ...imageJob, thinking: "ultra" }, "{nope"]) {
      const res = await call("POST", "/jobs", body);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "bad_request" } });
    }
  });

  it("stores thinking level on image jobs", async () => {
    const res = await call("POST", "/jobs", { ...imageJob, thinking: "medium" });
    expect(res.status).toBe(201);
    const created = (await res.json()) as Job;
    expect(created.request).toMatchObject({ type: "image", thinking: "medium" });
  });

  it("returns 413 for oversized bodies", async () => {
    const big = JSON.stringify({ ...imageJob, prompt: "x".repeat(2e6) });
    expect((await call("POST", "/jobs", big)).status).toBe(413);
  });

  it("returns 404 for unknown routes and jobs", async () => {
    const route = await call("GET", "/nope");
    expect(route.status).toBe(404);
    expect(await route.json()).toMatchObject({ error: { code: "not_found" } });
    const job = await call("GET", "/jobs/missing");
    expect(job.status).toBe(404);
    expect(await job.json()).toMatchObject({ error: { code: "job_not_found" } });
  });

  it("downloads a result file", async () => {
    const done = await createDone();
    const res = await call("GET", `/jobs/${done.id}/files/0`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(await res.text()).toBe("png-bytes");
    expect((await call("GET", `/jobs/${done.id}/files/5`)).status).toBe(404);
    fs.rmSync(done.results[0]!.path);
    expect((await call("GET", `/jobs/${done.id}/files/0`)).status).toBe(404);
  });

  it("enqueues video edit with ingredients, followUp and download", async () => {
    const res = await call("POST", "/media/edit", {
      mediaId: "vid1",
      prompt: "sunnier day",
      ingredients: ["tree.png"],
      followUp: true,
      download: true,
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as Job;
    expect(data.request).toMatchObject({
      type: "edit",
      mediaId: "vid1",
      prompt: "sunnier day",
      ingredients: ["tree.png"],
      followUp: true,
      download: true,
    });
  });

  it("rejects video edit with more than 3 ingredients or invalid combinations", async () => {
    const res1 = await call("POST", "/media/edit", {
      mediaId: "vid1",
      prompt: "sunnier day",
      ingredients: ["1", "2", "3", "4"],
    });
    expect(res1.status).toBe(400);

    const res2 = await call("POST", "/media/edit", {
      mediaId: "vid1",
      prompt: "sunnier day",
      followUp: true,
      from: 1,
    });
    expect(res2.status).toBe(400);
  });
});

describe("media", () => {
  it("lists the media of a project, saying whether it waited for a job", async () => {
    const res = await call("GET", "/media?project=My%20project");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      project: { id: "fake-project", name: "My project" },
      queued: false,
      media: [{ id: "fake-media-1", type: "image", title: "A fake cat" }],
    });
  });

  it("queues the download of a media as a job, saved in the configured folder", async () => {
    const res = await call("POST", "/media/download", { mediaId: "m1", upscale: "original" });
    expect(res.status).toBe(201);
    const created = (await res.json()) as Job;
    expect(created.request).toEqual({
      type: "download",
      mediaId: "m1",
      upscale: "original",
      outDir: path.join(dir, "out"),
    });
    expect(created.status).toBe("queued");
  });

  it("refuses a download without a media id or with an unknown quality", async () => {
    expect((await call("POST", "/media/download", {})).status).toBe(400);
    expect((await call("POST", "/media/download", { mediaId: "m1", upscale: "8k" })).status).toBe(
      400,
    );
  });
});

describe("driver routes", () => {
  it("answers doctor, selftest and models", async () => {
    expect(await (await call("POST", "/doctor")).json()).toMatchObject({ signedIn: true });
    expect(await (await call("POST", "/selftest")).json()).toMatchObject({ ok: true });
    expect(await (await call("GET", "/models")).json()).toHaveLength(2);
  });
});

describe("errors", () => {
  it("answers with the translated message, not the key", async () => {
    const res = await call("GET", "/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found" } });
  });

  it("keeps FlowPilotError code and message", async () => {
    driver.doctorError = new FlowPilotError("chrome_not_found", "core.config.unknownKey", {
      key: "x",
    });
    const res = await call("POST", "/doctor");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "chrome_not_found", message: "Unknown configuration key: x" },
    });
  });

  it("hides unexpected errors behind internal", async () => {
    driver.doctorError = new Error("secret");
    const res = await call("POST", "/doctor");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "internal", message: "Internal error" } });
  });
});

describe("credits and config", () => {
  it("reports credits", async () => {
    expect(await (await call("GET", "/credits")).json()).toEqual({
      monthTotal: 0,
      monthEstimate: 0,
    });
  });

  it("gets and updates config", async () => {
    const put = await call("PUT", "/config/outputs", { value: "3" });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ outputs: 3 });
    expect(await (await call("GET", "/config")).json()).toMatchObject({ outputs: 3 });
    expect((await call("PUT", "/config/bogus", { value: "1" })).status).toBe(400);
    expect((await call("PUT", "/config/outputs", {})).status).toBe(400);
  });
});

describe("shutdown", () => {
  it("answers, then removes service.json", async () => {
    const dataDir = path.join(dir, "data");
    expect(readServiceInfo(dataDir)).toBeDefined();
    const res = await call("POST", "/shutdown");
    expect(await res.json()).toEqual({ ok: true });
    for (let i = 0; i < 100 && readServiceInfo(dataDir); i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(readServiceInfo(dataDir)).toBeUndefined();
  });
});
