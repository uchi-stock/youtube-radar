/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// PWAのホーム画面アイコン（issue #148）。manifestとindex.htmlと実ファイルの
// ずれを、実機確認の前にテストで見つける。
const frontendDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(frontendDir, "public");

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

const manifest = JSON.parse(readFileSync(join(publicDir, "manifest.json"), "utf8")) as {
  name: string;
  short_name: string;
  display: string;
  theme_color: string;
  icons: ManifestIcon[];
};
const indexHtml = readFileSync(join(frontendDir, "index.html"), "utf8");

describe("PWA manifest（#148）", () => {
  it("インストールに必要な項目がそろっている", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.display).toBe("standalone");
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("manifestのアイコンがすべて実在する", () => {
    for (const icon of manifest.icons) {
      expect(icon.type).toBe("image/png");
      expect(existsSync(join(publicDir, icon.src)), icon.src).toBe(true);
    }
  });

  it("index.htmlがmanifest・apple-touch-icon・theme-colorを参照する", () => {
    expect(indexHtml).toContain('rel="manifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');
    expect(existsSync(join(publicDir, "apple-touch-icon.png"))).toBe(true);
    expect(indexHtml).toContain(`name="theme-color" content="${manifest.theme_color}"`);
  });
});
