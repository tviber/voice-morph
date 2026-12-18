import { expect, test } from "bun:test";
import { outputFilename, validateDuration, validateFile } from "../src/audio-file";

test("validates source and reference duration at the model cutoff", () => {
  expect(() => validateDuration(600, false)).not.toThrow();
  expect(() => validateDuration(600.01, false)).toThrow();
  expect(() => validateDuration(3, true)).not.toThrow();
  expect(() => validateDuration(25, true)).not.toThrow();
  for (const value of [0, 2.999, 25.001, NaN, Infinity]) {
    expect(() => validateDuration(value, true)).toThrow();
  }
});

test("checks file size without opening data", () => {
  expect(() => validateFile({ size: 0 })).toThrow();
  expect(() => validateFile({ size: 75 * 1024 * 1024 })).not.toThrow();
  expect(() => validateFile({ size: 75 * 1024 * 1024 + 1 })).toThrow();
});

test("keeps the source name and makes previews distinct", () => {
  expect(outputFilename("第1集.take02.m4a", "neural", false)).toBe("第1集.take02-音色转换.wav");
  expect(outputFilename("第1集.take02.m4a", "neural-accent", true)).toBe("第1集.take02-口音试听.wav");
  expect(outputFilename("第1集.take02.m4a", "neural-accent", false)).toBe("第1集.take02-口音转换.wav");
  expect(outputFilename("第1集.take02.m4a", "neural", true)).toBe("第1集.take02-音色试听.wav");
  expect(outputFilename(".wav", "child", false)).toBe("VoiceMorph-童声.wav");
  expect(outputFilename("a:b/c?", "child", false)).toBe("a_b_c_-童声.wav");
});
