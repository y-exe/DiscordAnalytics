"use client";

import Link from "next/link";

/**
 * Material Symbols (Rounded, FILL=1) からタブバーで使うアイコンのみインラインで描画する。
 * 出典: Google material-design-icons (Apache License 2.0)
 * https://github.com/google/material-design-icons
 */
const SYM_ICONS = {
  menu: {
    viewBox: "0 -960 960 960",
    d: "M160-240q-17 0-28.5-11.5T120-280q0-17 11.5-28.5T160-320h640q17 0 28.5 11.5T840-280q0 17-11.5 28.5T800-240H160Zm0-200q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520h640q17 0 28.5 11.5T840-480q0 17-11.5 28.5T800-440H160Zm0-200q-17 0-28.5-11.5T120-680q0-17 11.5-28.5T160-720h640q17 0 28.5 11.5T840-680q0 17-11.5 28.5T800-640H160Z",
  },
  bar_chart: {
    viewBox: "0 -960 960 960",
    d: "M680-160q-17 0-28.5-11.5T640-200v-200q0-17 11.5-28.5T680-440h80q17 0 28.5 11.5T800-400v200q0 17-11.5 28.5T760-160h-80Zm-240 0q-17 0-28.5-11.5T400-200v-560q0-17 11.5-28.5T440-800h80q17 0 28.5 11.5T560-760v560q0 17-11.5 28.5T520-160h-80Zm-240 0q-17 0-28.5-11.5T160-200v-360q0-17 11.5-28.5T200-600h80q17 0 28.5 11.5T320-560v360q0 17-11.5 28.5T280-160h-80Z",
  },
  auto_awesome: {
    viewBox: "0 0 24 24",
    d: "M19 8.3q-.125 0-.262-.075Q18.6 8.15 18.55 8l-.8-1.75-1.75-.8q-.15-.05-.225-.188Q15.7 5.125 15.7 5t.075-.263Q15.85 4.6 16 4.55l1.75-.8.8-1.75q.05-.15.188-.225.137-.075.262-.075t.263.075q.137.075.187.225l.8 1.75 1.75.8q.15.05.225.187.075.138.075.263t-.075.262Q22.15 5.4 22 5.45l-1.75.8-.8 1.75q-.05.15-.187.225-.138.075-.263.075Zm0 14q-.125 0-.262-.075-.138-.075-.188-.225l-.8-1.75-1.75-.8q-.15-.05-.225-.188-.075-.137-.075-.262t.075-.262q.075-.138.225-.188l1.75-.8.8-1.75q.05-.15.188-.225.137-.075.262-.075t.263.075q.137.075.187.225l.8 1.75 1.75.8q.15.05.225.188.075.137.075.262t-.075.262q-.075.138-.225.188l-1.75.8-.8 1.75q-.05.15-.187.225-.138.075-.263.075ZM9 18.575q-.275 0-.525-.15T8.1 18l-1.6-3.5L3 12.9q-.275-.125-.425-.375-.15-.25-.15-.525t.15-.525q.15-.25.425-.375l3.5-1.6L8.1 6q.125-.275.375-.425.25-.15.525-.15t.525.15q.25.15.375.425l1.6 3.5 3.5 1.6q.275.125.425.375.15.25.15.525t-.15.525q-.15.25-.425.375l-3.5 1.6L9.9 18q-.125.275-.375.425-.25.15-.525.15Z",
  },
  group: {
    viewBox: "0 -960 960 960",
    d: "M40-272q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v32q0 33-23.5 56.5T600-160H120q-33 0-56.5-23.5T40-240v-32Zm698 112q11-18 16.5-38.5T760-240v-40q0-44-24.5-84.5T666-434q51 6 96 20.5t84 35.5q36 20 55 44.5t19 53.5v40q0 33-23.5 56.5T840-160H738ZM360-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47Zm400-160q0 66-47 113t-113 47q-11 0-28-2.5t-28-5.5q27-32 41.5-71t14.5-81q0-42-14.5-81T544-792q14-5 28-6.5t28-1.5q66 0 113 47t47 113Z",
  },
  share: {
    viewBox: "0 -960 960 960",
    d: "M720-80q-50 0-85-35t-35-85q0-7 1-14.5t3-13.5L322-392q-17 15-38 23.5t-44 8.5q-50 0-85-35t-35-85q0-50 35-85t85-35q23 0 44 8.5t38 23.5l282-164q-2-6-3-13.5t-1-14.5q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35q-23 0-44-8.5T638-672L356-508q2 6 3 13.5t1 14.5q0 7-1 14.5t-3 13.5l282 164q17-15 38-23.5t44-8.5q50 0 85 35t35 85q0 50-35 85t-85 35Z",
  },
} as const;

type SymName = keyof typeof SYM_ICONS;

/** Material Symbols を currentColor 塗りのインラインSVGとして描く */
function SymIcon({ name, className }: { name: SymName; className?: string }) {
  const { viewBox, d } = SYM_ICONS[name];
  return (
    <svg viewBox={viewBox} fill="currentColor" aria-hidden="true" className={className}>
      <path d={d} />
    </svg>
  );
}

/** タブバーのページ遷移項目 (メニュー以外) */
export interface TabBarItem {
  key: "summary" | "ai" | "members" | "relation";
  label: string;
  href: string;
  active: boolean;
}

const ITEM_ICON: Record<TabBarItem["key"], SymName> = {
  summary: "bar_chart",
  ai: "auto_awesome",
  members: "group",
  relation: "share",
};

/**
 * モバイル専用の下部タブバー。
 * 左端の「メニュー」はドロワー開閉、残り4つは各ページへの遷移。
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
      <ul className="flex pb-[env(safe-area-inset-bottom)]">
        <li className="min-w-0 flex-1 text-center">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="メニューを開く"
            className="block w-full px-0 py-2 text-center text-sidebar-text transition-colors hover:text-sidebar-text-strong"
          >
            <SymIcon name="menu" className="mx-auto h-6 w-6" />
            <div className="mt-1 text-[10px] font-bold leading-none">メニュー</div>
          </button>
        </li>
        {items.map((item) => (
          <li key={item.key} className="min-w-0 flex-1 text-center">
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`block px-0 py-2 transition-colors ${
                item.active
                  ? "text-accent-data"
                  : "text-sidebar-text hover:text-sidebar-text-strong"
              }`}
            >
              <SymIcon name={ITEM_ICON[item.key]} className="mx-auto h-6 w-6" />
              <div className="mt-1 text-[10px] font-bold leading-none">{item.label}</div>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
