/** 例外や任意の値を、画面に出すエラーメッセージへ整形する。 */
export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
