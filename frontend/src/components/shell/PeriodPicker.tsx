"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  lastMonthlyHref,
  latestPublishedMonth,
  periodHref,
  recentMonths,
  type Period,
} from "@/lib/period";
import { fetchAPI } from "@/lib/api";

interface MonthCandidate {
  year: number;
  month: number;
  /** 月の発言件数 (取得失敗時のフォールバックでは不明のためnull) */
  count: number | null;
}

/** 月候補のキャッシュ (/stats/history/total = 日次データから月別件数を集計)。
 * backendのLIVE TTLは10分なのでクライアント側も10分で同期する */
const MONTH_COUNTS_TTL = 600000;
let monthCountsCache: { ts: number; months: Map<string, number> } | null = null;

/** 月→発言件数のマップを取得する。日次データは発言がある日だけ含まれるため、
 * データに存在しない月 = 発言0件の月 (候補から外す) として扱える */
async function fetchMonthCounts(): Promise<Map<string, number>> {
  if (monthCountsCache && Date.now() - monthCountsCache.ts < MONTH_COUNTS_TTL) {
    return monthCountsCache.months;
  }
  const res = await fetchAPI("/stats/history/total", { retries: 1, timeout: 60000 });
  if (!res.ok) throw new Error(String(res.status));
  const body = (await res.json()) as {
    chart_data?: Array<{ date: string; total: number }>;
  };
  const months = new Map<string, number>();
  for (const point of body.chart_data ?? []) {
    const [yearStr, monthStr] = point.date.split("-");
    if (!yearStr || !monthStr) continue;
    // YYYY-MM 形式に正規化 (月の桁を統一しないと辞書順比較が誤るため)
    const key = `${Number(yearStr)}-${String(Number(monthStr)).padStart(2, "0")}`;
    months.set(key, (months.get(key) ?? 0) + Number(point.total));
  }
  monthCountsCache = { ts: Date.now(), months };
  return months;
}

/** 月→件数のマップから、新しい順の候補リストを作る。
 * 0件の月は含めないが、選択中の月は0件でも一覧に残す (表示状態を分かるようにするため)。
 * 未公開の月 (今月など) は実データがあっても候補にしない */
function buildMonthCandidates(counts: Map<string, number>, selected: Period): MonthCandidate[] {
  const latest = latestPublishedMonth();
  const latestKey = `${latest.year}-${String(latest.month).padStart(2, "0")}`;
  const list: MonthCandidate[] = [...counts.entries()]
    .filter(([key]) => key <= latestKey)
    .map(([key, count]) => {
      const [year, month] = key.split("-").map(Number);
      return { year: year ?? 0, month: month ?? 0, count };
    })
    .filter((entry) => entry.year > 0 && entry.month > 0)
    .sort((a, b) => b.year - a.year || b.month - a.month);
  // 現在表示中の月が0件なら、選択状態が分かるように先頭に足す
  if (
    !selected.isAll &&
    selected.year !== null &&
    selected.month !== null &&
    !counts.has(`${selected.year}-${String(selected.month).padStart(2, "0")}`)
  ) {
    list.unshift({ year: selected.year, month: selected.month, count: 0 });
  }
  return list;
}

/** YYYY-MM 形式のキーを作る */
const monthKey = (m: { year: number; month: number }): string =>
  `${m.year}-${String(m.month).padStart(2, "0")}`;

/** 指定月を delta 月ずらす */
function shiftMonth(
  m: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const d = new Date(Date.UTC(m.year, m.month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/**
 * 期間セレクタ (Annictの季節ナビと同じ構成: 前月リンク / 現在の期間ドロップダウン / 次月リンク)。
 * 現在のパスの m クエリを更新する (既定月でも常に m= を付ける)。
 */
export default function PeriodPicker({ period }: { period: Period }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  /** 月→発言件数のマップ。null = 未読み込み */
  const [monthCounts, setMonthCounts] = useState<Map<string, number> | null>(null);
  /** 取得失敗フラグ。trueのときは直近24ヶ月の固定リストにフォールバック */
  const [monthsFailed, setMonthsFailed] = useState(false);

  // 表示時に月候補を読み込む (前月/次月の停止位置判定とドロップダウン項目のため)。
  // クライアント側で10分キャッシュされるのでページ遷移では再取得されない
  useEffect(() => {
    if (monthCounts || monthsFailed) return;
    let cancelled = false;
    fetchMonthCounts()
      .then((months) => {
        if (!cancelled) setMonthCounts(months);
      })
      .catch(() => {
        if (!cancelled) setMonthsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [monthCounts, monthsFailed]);

  /** ドロップダウンに表示する月候補。0件の月は含めない (選択中の月を除く) */
  const candidates: MonthCandidate[] = useMemo(() => {
    if (monthsFailed) {
      // 取得失敗時は固定の直近24ヶ月のフォールバック
      return recentMonths(24).map(({ year, month }) => ({ year, month, count: null }));
    }
    if (!monthCounts) return [];
    return buildMonthCandidates(monthCounts, period);
  }, [monthCounts, monthsFailed, period]);

  const go = (href: string) => router.push(href);

  const label = (m: { year: number; month: number }): string => `${m.year}年${m.month}月`;

  const monthHref = (year: number, month: number): string => {
    const next = new URLSearchParams(searchParams.toString());
    next.set("m", `${year}-${month}`);
    const query = next.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const allHref = periodHref(pathname, { key: "all", year: null, month: null, isAll: true });

  /** 選択中の期間 (全期間のときはnull) */
  const monthly =
    period.isAll || period.year === null || period.month === null
      ? null
      : { year: period.year, month: period.month };
  const prev = monthly ? shiftMonth(monthly, -1) : null;
  const next = monthly ? shiftMonth(monthly, 1) : null;

  // 次月は最新公開月で止める。前月は発言がある最古の月で止める (候補を取得できるまでは押せる)
  const latest = latestPublishedMonth();
  const earliestKey = candidates.length > 0 ? monthKey(candidates[candidates.length - 1]) : null;
  const prevDisabled = prev === null || (earliestKey !== null && monthKey(prev) < earliestKey);
  const nextDisabled = next === null || monthKey(next) > monthKey(latest);

  return (
    <nav aria-label="期間切り替え" className="flex items-center justify-center gap-1">
      {/* 前の月。全期間中は直前の月別表示に戻る */}
      <button
        type="button"
        disabled={!period.isAll && prevDisabled}
        onClick={() => {
          if (period.isAll) go(lastMonthlyHref(pathname, searchParams));
          else if (prev) go(monthHref(prev.year, prev.month));
        }}
        aria-label={period.isAll ? undefined : "前の月"}
        className="inline-flex h-10 items-center gap-1 rounded-xl px-1.5 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2 sm:text-xs"
      >
        <ChevronLeft className="h-4.5 w-4.5 sm:h-4 sm:w-4" aria-hidden="true" />
        {period.isAll ? <span>月ごとに戻る</span> : prev && <span>{label(prev)}</span>}
      </button>

      {/* 現在の期間。ドロップダウンで月 (発言0件の月を除く) と全期間を選べる */}
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-sm font-bold text-foreground shadow-xs transition-colors hover:bg-muted sm:h-9 sm:px-3 sm:text-xs">
          {monthly ? label(monthly) : "全期間"}
          <ChevronDown className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="max-h-72 overflow-y-auto">
          {monthCounts === null && !monthsFailed ? (
            <DropdownMenuItem disabled className="text-sm font-bold text-muted-foreground">
              読み込み中…
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem
                className={`justify-between text-sm font-bold ${period.isAll ? "bg-muted" : ""}`}
                onSelect={() => go(allHref)}
              >
                全期間
                {period.isAll && <span className="text-xs text-muted-foreground">表示中</span>}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {candidates.map((candidate) => {
                const href = monthHref(candidate.year, candidate.month);
                const selected =
                  !period.isAll &&
                  period.year === candidate.year &&
                  period.month === candidate.month;
                return (
                  <DropdownMenuItem
                    key={`${candidate.year}-${candidate.month}`}
                    className={`justify-between text-sm font-bold ${selected ? "bg-muted" : ""}`}
                    onSelect={() => go(href)}
                  >
                    {candidate.year}年{candidate.month}月
                    {selected && <span className="text-xs text-muted-foreground">表示中</span>}
                  </DropdownMenuItem>
                );
              })}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* 次の月 (全期間中は非表示) */}
      {!period.isAll && (
        <button
          type="button"
          disabled={nextDisabled}
          onClick={() => next && go(monthHref(next.year, next.month))}
          aria-label="次の月"
          className="inline-flex h-10 items-center gap-1 rounded-xl px-1.5 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2 sm:text-xs"
        >
          {next && <span>{label(next)}</span>}
          <ChevronRight className="h-4.5 w-4.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}