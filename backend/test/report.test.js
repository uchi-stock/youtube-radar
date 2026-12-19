import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reportToJobSummary } from "../src/lib/report.js";

describe("reportToJobSummary", () => {
  it("要約を区切り付きで追記し、既存の内容を消さない", async () => {
    const dir = await mkdtemp(join(tmpdir(), "youtube-radar-report-"));
    const summaryPath = join(dir, "summary.md");
    await writeFile(summaryPath, "既存の行\n");

    await reportToJobSummary("要約1", { summaryPath });
    await reportToJobSummary("要約2", { summaryPath });

    await expect(readFile(summaryPath, "utf8")).resolves.toBe(
      "既存の行\n要約1\n\n---\n\n要約2\n\n---\n\n",
    );
  });

  it("出力先が未設定なら何もしない（エラーにもならない）", async () => {
    await expect(reportToJobSummary("要約", { summaryPath: undefined })).resolves.toBeUndefined();
    await expect(reportToJobSummary("要約", { summaryPath: "" })).resolves.toBeUndefined();
  });
});
