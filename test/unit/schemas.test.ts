import { describe, expect, it } from "vitest";
import {
  ExtendFields,
  JobRequest,
  VideoEditFields,
  VideoEditRequest,
} from "../../src/core/schemas.js";

describe("JobRequest", () => {
  it("parses a valid request and defaults outputs to 1", () => {
    const parsed = JobRequest.parse({ type: "image", prompt: "a cat" });
    expect(parsed.outputs).toBe(1);
  });

  it("rejects outputs above 4", () => {
    const result = JobRequest.safeParse({ type: "image", prompt: "a cat", outputs: 5 });
    expect(result.success).toBe(false);
  });

  it("rejects an empty prompt", () => {
    expect(JobRequest.safeParse({ type: "video", prompt: "" }).success).toBe(false);
  });
});

describe("VideoEditFields", () => {
  it("parses valid edit fields with ingredients, followUp and download", () => {
    const parsed = VideoEditFields.parse({
      mediaId: "m1",
      prompt: "make it sunny",
      ingredients: ["ing1", "ing2"],
      followUp: true,
      download: true,
    });
    expect(parsed.ingredients).toEqual(["ing1", "ing2"]);
    expect(parsed.followUp).toBe(true);
    expect(parsed.download).toBe(true);
  });

  it("rejects more than 3 ingredients", () => {
    const result = VideoEditFields.safeParse({
      mediaId: "m1",
      prompt: "make it sunny",
      ingredients: ["1", "2", "3", "4"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects followUp combined with from or to", () => {
    expect(
      VideoEditFields.safeParse({
        mediaId: "m1",
        prompt: "make it sunny",
        followUp: true,
        from: 0,
      }).success,
    ).toBe(false);

    expect(
      VideoEditFields.safeParse({
        mediaId: "m1",
        prompt: "make it sunny",
        followUp: true,
        to: 5,
      }).success,
    ).toBe(false);

    expect(
      VideoEditRequest.safeParse({
        type: "edit",
        mediaId: "m1",
        prompt: "make it sunny",
        followUp: true,
        from: 2,
        to: 8,
      }).success,
    ).toBe(false);
  });

  it("allows edit without download", () => {
    const parsed = VideoEditFields.parse({
      mediaId: "m1",
      prompt: "make it sunny",
    });
    expect(parsed.download).toBeUndefined();

    const parsedFalse = VideoEditFields.parse({
      mediaId: "m1",
      prompt: "make it sunny",
      download: false,
    });
    expect(parsedFalse.download).toBe(false);
  });

  it("ExtendFields omits ingredients and followUp", () => {
    const parsed = ExtendFields.parse({
      mediaId: "m1",
      prompt: "what next",
      download: true,
    });
    expect(parsed.download).toBe(true);
    expect("ingredients" in parsed).toBe(false);
    expect("followUp" in parsed).toBe(false);
  });

  it("VideoEditRequest parses edit and extend union", () => {
    const edit = VideoEditRequest.parse({
      type: "edit",
      mediaId: "m1",
      prompt: "edit prompt",
      ingredients: ["a.jpg"],
      followUp: true,
      download: false,
    });
    expect(edit.type).toBe("edit");
    const extend = VideoEditRequest.parse({
      type: "extend",
      mediaId: "m1",
      prompt: "extend prompt",
    });
    expect(extend.type).toBe("extend");
  });
});
