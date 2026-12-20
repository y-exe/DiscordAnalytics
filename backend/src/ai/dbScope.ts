/**
 * AI db_query から読み取れるテーブルの許可リスト。
 *
 * 本番のPostgreSQLは1つのDB・1スキーマを複数アプリ (tokumei等) と共有しており、
 * 接続ロール (discord_app) は全テーブルの所有者なので、コード側での絞り込みが必須。
 * 本番ではさらに AI_DB_DSN で analytics テーブルのみSELECT可能な専用ロールを使い、
 * ここでの許可リスト検査と二段構えにする (未設定の環境でもコード側で守られる)。
 */
export const AI_ALLOWED_TABLES = [
  "messages",
  "users",
  "channels",
  "guilds",
  "guild_members",
  "guild_domains",
] as const;

const allowedTables = new Set<string>(AI_ALLOWED_TABLES);

export function isAllowedTable(name: string): boolean {
  return allowedTables.has(name);
}

/** EXPLAIN (FORMAT JSON) の出力から参照リレーション名をすべて集める */
export function collectPlanRelations(node: unknown, found?: Set<string>): Set<string> {
  const result = found ?? new Set<string>();
  if (Array.isArray(node)) {
    for (const item of node) collectPlanRelations(item, result);
    return result;
  }
  if (node === null || typeof node !== "object") return result;
  for (const value of Object.values(node as Record<string, unknown>)) {
    if (typeof value === "string") continue;
    if (value && typeof value === "object") collectPlanRelations(value, result);
  }
  const relation = (node as Record<string, unknown>)["Relation Name"];
  if (typeof relation === "string") result.add(relation);
  return result;
}

/** プラン木に許可リスト外のテーブルが含まれる場合、その名前を含むエラーメッセージを返す */
export function planRelationViolation(plan: unknown): string | null {
  const names = collectPlanRelations(plan);
  const unknown = [...names].filter((name) => !allowedTables.has(name));
  return unknown.length > 0 ? `Table not allowed: ${unknown.join(", ")}` : null;
}
