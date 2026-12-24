"use client";

import Link from "next/link";
import {
  ChartColumn,
  Menu,
  Share2,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface TabBarItem {
  key: "summary" | "ai" | "members" | "relation";
  label: string;
  href: string;
  active: boolean;
}

/** サイドバーと同じ lucide アイコン */
const ITEM_ICON: Record<TabBarItem["key"], LucideIcon> = {
  summary: ChartColumn,
  ai: Sparkles,
  members: Users,
  relation: Share2,
};

/**
 * モバイル専用の下部タブバー。
 * 左端の「メニュー」はドロワー開閉、残り4つは各ページへの遷移。
 * アイコンはサイドバーと同じものを使い、選択中は青字ではなく
 * ラベル太字 + アイコン塗りつぶし・線を太くして区別する。
 */
export default function TabBar({
  items,
  onOpenMenu,
}: {
  items: TabBarItem[];
  onOpenMenu: () => void;
}) {
  return (
    <nav
      aria-label="モバイルメインナビゲーション"
      className="sidebar-dark fixed inset-x-0 bottom-0 z-50 border-t border-sidebar-border bg-sidebar md:hidden"
    >
      {/* ホームインジケーター等のセーフエリア分を下に確保 */}
      <ul className="flex items-center justify-around pb-[env(safe-area-inset-bottom)]">
        <li className="min-w-0 flex-1 px-0 text-center">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="メニューを開く"
            className="block w-full py-2 text-center text-sidebar-text transition-colors hover:text-sidebar-text-strong"
          >
            <Menu aria-hidden="true" className="mx-auto h-4.5 w-4.5" />
            <div className="mt-1 text-sm leading-none">メニュー</div>
          </button>
        </li>
        {items.map((item) => {
          const Icon = ITEM_ICON[item.key];
          return (
            <li key={item.key} className="min-w-0 flex-1 px-0 text-center">
              <Link
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className="block py-2 text-center text-sidebar-text transition-colors hover:text-sidebar-text-strong"
              >
                <Icon
                  aria-hidden="true"
                  className="mx-auto h-4.5 w-4.5"
                  fill={item.active ? "currentColor" : undefined}
                  strokeWidth={item.active ? 2.5 : 2}
                />
                <div className={`mt-1 text-sm leading-none ${item.active ? "font-bold" : ""}`}>
                  {item.label}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
