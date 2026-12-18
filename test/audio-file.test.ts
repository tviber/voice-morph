import { expect, test } from "bun:test";
import { validateDuration } from "../src/audio-file";

test("validates source and reference duration", () => {
  expect(() => validateDuration(600, false)).not.toThrow();
  expect(() => validateDuration(601, false)).toThrow();
  expect(() => validateDuration(3, true)).not.toThrow();
  expect(() => validateDuration(30, true)).not.toThrow();
  for (const value of [0, 2.9, 30.1, NaN, Infinity]) {
    expect(() => validateDuration(value, true)).toThrow();
  }
});
