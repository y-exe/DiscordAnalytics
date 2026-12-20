import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** 2026年11月の脆弱性 (AI機能からの共有DB内データ参照) のお詫び。掲載を終える際は削除する。 */
export default function ApologyNotice() {
  return (
    <Alert className="mb-5 border-amber-500/40 bg-amber-500/10 [&>svg]:text-amber-600">
      <ShieldAlert />
      <AlertTitle>お詫び</AlertTitle>
      <AlertDescription className="text-foreground/90">
        2026年11月25日〜12月20日の間、当AI機能から当サイト以外のデータ
        (匿名投稿サービスの投稿・非公開チャンネルの統計) を参照できる状態でした。
        12月20日に修正済みです。ご迷惑をおかけし申し訳ありません。
      </AlertDescription>
    </Alert>
  );
}