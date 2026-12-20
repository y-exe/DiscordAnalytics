import { Alert, AlertDescription } from "@/components/ui/alert";

/** 2026年11月の脆弱性 (AI機能からの共有DB内データ参照) のお詫び。掲載を終える際は削除する。 */
export default function ApologyNotice() {
  return (
    <Alert className="mb-5 border-none bg-amber-500/10">
      <AlertDescription className="text-foreground/90">
        11月25日〜12月20日の間、当AI機能から当サイト以外のデータを参照できる状態でした。
        12月20日に修正済みです。ご迷惑をおかけし申し訳ありません。
      </AlertDescription>
    </Alert>
  );
}