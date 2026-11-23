import { describe, expect, it } from "vitest";
import { JobRequest, type Job } from "../../src/core/schemas.js";
import { FakeDriver } from "../fakes/fake-driver.js";

const job: Job = {
  id: "j1",
  request: JobRequest.parse({ type: "video", prompt: "a cat", outputs: 2 }),
  status: "queued",
  createdAt: new Date(0).toISOString(),
  results: [],
};

describe("FakeDriver", () => {
  it("returns results and credits", async () => {
    const out = await new FakeDriver().run(job);
    expect(out.results).toHaveLength(2);
    expect(out.credits).toBe(40);
  });

  it("returns mediaId for edit even without download, and file path only with download", async () => {
    const editWithoutDownload: Job = {
      id: "j2",
      request: { type: "edit", mediaId: "m1", prompt: "p" },
      status: "queued",
      createdAt: new Date(0).toISOString(),
      results: [],
    };
    const out1 = await new FakeDriver().run(editWithoutDownload);
    expect(out1.results).toHaveLength(1);
    expect(out1.results[0]?.mediaId).toBe("j2-media-1");
    expect(out1.results[0]?.path).toBe("");
    expect(out1.credits).toBe(20);

    const editWithDownload: Job = {
      id: "j3",
      request: { type: "edit", mediaId: "m1", prompt: "p", download: true },
      status: "queued",
      createdAt: new Date(0).toISOString(),
      results: [],
    };
    const out2 = await new FakeDriver().run(editWithDownload);
    expect(out2.results).toHaveLength(1);
    expect(out2.results[0]?.mediaId).toBe("j3-media-1");
    expect(out2.results[0]?.path).toBe("fake-out/j3-1.mp4");
    expect(out2.credits).toBe(20);
  });

  it("rejects followUp combined with segment options in edit", async () => {
    const invalidJob: Job = {
      id: "j4",
      request: { type: "edit", mediaId: "m1", prompt: "p", followUp: true, from: 0 },
      status: "queued",
      createdAt: new Date(0).toISOString(),
      results: [],
    };
    await expect(new FakeDriver().run(invalidJob)).rejects.toThrow();
  });

  it("throws in failure mode", async () => {
    await expect(new FakeDriver({ fail: true }).run(job)).rejects.toThrow();
  });
});
