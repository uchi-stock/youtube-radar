import { expect, test } from "./coverageFixture.js"; // symlink
import { login, mockGoogleLogin } from "./mockGoogleLogin.js";
import { captureScreenshot } from "./screenshot.js"; // symlink

// ErrorBoundary（issue #198）のE2E検証。YouTube Data APIの応答が想定と違う形
// （チャンネル名が文字列でない）だと描画時に例外になるため、画面全体が落ちずに
// フォールバックが表示され、例外がbackendのPOST /client-errorsへ報告されることを
// 確認する。
test("描画時の例外ではフォールバックを表示しbackendへ報告する", async ({ page }, testInfo) => {
  await mockGoogleLogin(page, [{ channelId: "UC_test_channel", title: "テストチャンネル" }]);

  // 登録チャンネル一覧の応答だけ、チャンネル名を文字列でない形へ差し替える
  await page.route("https://www.googleapis.com/youtube/v3/subscriptions**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            snippet: {
              resourceId: { channelId: "UC_test_channel" },
              title: { unexpected: "shape" },
              thumbnails: { default: { url: "https://example.com/thumbnail.jpg" } },
            },
          },
        ],
      }),
    }),
  );

  const clientErrorRequest = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().endsWith("/client-errors"),
  );
  await page.route("**/client-errors", (route) =>
    route.fulfill({ status: 204, contentType: "application/json", body: "" }),
  );

  await login(page);

  await expect(page.getByRole("heading", { name: "エラーが発生しました" })).toBeVisible();
  await expect(page.getByRole("button", { name: "再読み込み" })).toBeVisible();

  const request = await clientErrorRequest;
  const body = JSON.parse(request.postData() ?? "{}") as { message?: string; path?: string };
  expect(body.message).toBeTruthy();
  expect(body.path).toBe("/");

  await captureScreenshot(page, testInfo, "error-boundary", "エラー境界のフォールバック");
});
