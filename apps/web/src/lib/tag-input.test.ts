import { describe, expect, it } from "vitest";
import { joinTagInput, splitTagInput } from "./tag-input";

describe("splitTagInput", () => {
  it("keeps the spaces inside a tag name", () => {
    expect(splitTagInput("API Gateway, AWS")).toEqual(["API Gateway", "AWS"]);
  });

  it("splits on ASCII, fullwidth and ideographic commas and on line breaks", () => {
    expect(splitTagInput("Docker,ネットワーク，linux、kernel\nweb基礎\r\nAPI Gateway")).toEqual([
      "Docker",
      "ネットワーク",
      "linux",
      "kernel",
      "web基礎",
      "API Gateway",
    ]);
  });

  it("trims each name and drops empty ones", () => {
    expect(splitTagInput("  Docker ,, \n , AWS  ,")).toEqual(["Docker", "AWS"]);
    expect(splitTagInput("")).toEqual([]);
    expect(splitTagInput(" , ")).toEqual([]);
  });

  it("round-trips the saved tags shown in the field", () => {
    const saved = ["API Gateway", "AWS", "web基礎"];
    expect(splitTagInput(joinTagInput(saved))).toEqual(saved);
  });
});
