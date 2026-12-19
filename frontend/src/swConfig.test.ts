/// <reference types="node" />
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Service Worker設定（public/sw-config.js）。アカウントごとに内容が変わる
// YouTube Data API・userinfo APIをキャッシュ対象へ戻してしまうと、
// 別アカウントの内容が残るおそれがあるため、その意図をテストで固定する。
const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const source = readFileSync(join(publicDir, "sw-config.js"), "utf8");

interface SwConfig {
  cacheVersion: string;
  precacheUrls: string[];
  apiHostnames: string[];
}

function loadConfig(): SwConfig {
  // 設定ファイルを実行せず、代入されている値だけを取り出す。
  const cacheVersion = /cacheVersion:\s*"([^"]+)"/.exec(source)?.[1];
  const precache = /precacheUrls:\s*\[([^\]]*)\]/.exec(source)?.[1] ?? "";
  const apiHosts = /apiHostnames:\s*\[([^\]]*)\]/.exec(source)?.[1] ?? "";
  const strings = (value: string) =>
    [...value.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  if (!cacheVersion) throw new Error("cacheVersionが見つかりません");
  return {
    cacheVersion,
    precacheUrls: strings(precache),
    apiHostnames: strings(apiHosts),
  };
}

describe("Service Worker設定", () => {
  it("先読みはトップページだけにする", () => {
    expect(loadConfig().precacheUrls).toEqual(["/"]);
  });

  it("アカウントごとに内容が変わるAPIをキャッシュ対象にしない", () => {
    expect(loadConfig().apiHostnames).toEqual([]);
  });

  it("キャッシュの版が分かる形になっている", () => {
    expect(loadConfig().cacheVersion).toMatch(/^v\d+$/);
  });
});
