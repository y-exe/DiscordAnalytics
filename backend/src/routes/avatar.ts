/**
 * Discord CDN アセットの同一オリジンプロキシ (/api/avatar/avatars/... 等)。
 *
 * - img-src を 'self' に閉じる (利用者のIPをDiscordに直接見せない)
 * - 許可するアセット種別を限定し、パストラバーサル・任意URLの中継を禁止する
 * - 成功レスポンスをメモリにキャッシュし、同一URLの同時fetchを1つにまとめる
 *   (1ページで数十枚のアバターが要求されるため、Discord CDNへのfetchを削減する)
 * - レスポンスは24時間のブラウザキャッシュ (URLはハッシュベースで不変なため安全)
 */
import type { Context, Hono } from "hono";
import type { AppEnv } from "../types";
import type { RouteHelpers } from "./context";

const DISCORD_CDN = "https://cdn.discordapp.com/";
/** 予備ホスト。cdn.discordapp.com の assets/collectibles 配下は ".." を含むslug
 * (buffering... 等) を400で拒否するが、メディアプロキシ側では配信されている */
const MEDIA_PROXY_CDN = "https://media.discordapp.net/";

/** プロキシを許可するDiscord CDNアセット種別 (それ以外は404) */
const ALLOWED_PATH =
  /^(?:avatars|embed\/avatars|clan-badges|banners|avatar-decoration-presets|nameplates|role-icons|emojis|assets\/collectibles)\/[A-Za-z0-9_~!$&'()*+,;=:@.%-]+(?:\/[A-Za-z0-9_~!$&'()*+,;=:@.%-]+)*\.(?:png|webp|gif|jpe?g|apng)$/;

/** 上流へ素通ししてよいクエリパラメータ (サイズ指定などDiscord CDNの公式パラメータ) */
/** 動画ネームプレート (collectibles shop商品)。静画 static.png と動画 video のみ許可 */
const ALLOWED_MEDIA_V1_PATH = /^media\/v1\/collectibles-shop\/\d+\/(?:video|static\.png)$/;

/** 上流へ素通ししてよいクエリパラメータ (サイズ指定などDiscord CDNの公式パラメータ) */
const ALLOWED_QUERY_KEY = /^(?:size|publisher_restricted|passthrough)$/;

/** メモリキャッシュ: 合計128MiBまで (メモリ1Gi制限の~12%)。TTL 24時間 */
const CACHE_BUDGET_BYTES = 128 * 1024 * 1024;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** 1枚あたりのキャッシュ上限 (超える画像はキャッシュせず素通しする) */
const CACHE_MAX_BYTES = 512 * 1024;

/** 画像プロキシのレート制限 (IPごと 10分あたり2400リクエスト)。NGINX側でもキャッシュする */
const RATE_LIMIT_MAX = 2400;
const RATE_LIMIT_WINDOW_SEC = 600;

interface CacheEntry {
  body: Buffer;
  contentType: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
let cacheBytes = 0;
/** 同一URLへの同時fetchを1つにまとめる */
const inFlight = new Map<
  string,
  Promise<{ body: Buffer; contentType: string; cacheable: boolean } | null>
>();

function cacheGet(key: string): CacheEntry | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    cacheBytes -= hit.body.length;
    return null;
  }
  // LRU: 参照時に末尾へ移動
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function cacheSet(key: string, entry: CacheEntry): void {
  // 予算超過時は古いエントリから排除 (LRU)
  while (cacheBytes + entry.body.length > CACHE_BUDGET_BYTES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    const evicted = cache.get(oldest);
    cacheBytes -= evicted?.body.length ?? 0;
    cache.delete(oldest);
  }
  cache.set(key, entry);
  cacheBytes += entry.body.length;
}

/** 上流 (Discord CDN) から取得。同一URLの同時リクエストは1つのfetchにまとめる。
 * 大きい画像は cacheable=false で返す (404にはしない)。
 * 本家CDNで失敗したらメディアプロキシにフォールバックする
 * (collectiblesの一部はcdn側で400、media側では配信されており相互補完の関係) */
function fetchUpstream(
  upstreamUrl: string,
): Promise<{ body: Buffer; contentType: string; cacheable: boolean } | null> {
  const existing = inFlight.get(upstreamUrl);
  if (existing) return existing;

  const promise = (async () => {
    const hosts = [DISCORD_CDN, MEDIA_PROXY_CDN];
    for (let i = 0; i < hosts.length; i++) {
      try {
        const upstream = await fetch(`${hosts[i]}${upstreamUrl}`, {
          signal: AbortSignal.timeout(10_000),
        });
        if (!upstream.ok || !upstream.body) continue;
        const body = Buffer.from(await upstream.arrayBuffer());
        if (body.length === 0) continue;
        return {
          body,
          contentType: upstream.headers.get("Content-Type") ?? "image/webp",
          cacheable: body.length <= CACHE_MAX_BYTES,
        };
      } catch {
        // タイムアウト等は次のホストへ
      }
    }
    return null;
  })().finally(() => inFlight.delete(upstreamUrl));

  inFlight.set(upstreamUrl, promise);
  return promise;
}

export function register(app: Hono<AppEnv>, h: RouteHelpers): void {
  const { cache: rateCache, getPeerIp } = h;

  app.get("/avatar/*", async (c: Context) => {
    const relPath = c.req.path.slice("/avatar/".length);
    // パストラバーサルと許可外アセットを拒否 (open proxy化を防ぐ)
    // NOTE: "buffering..." のような ".." を含むslugが実在するためセグメント単位で判定する
    const isTraversal = relPath.split("/").some((s) => s === "." || s === "..");
    if (isTraversal || (!ALLOWED_PATH.test(relPath) && !ALLOWED_MEDIA_V1_PATH.test(relPath))) {
      return c.text("Not Found", 404);
    }
    // 帯域のabuse対策 (NGINX側でキャッシュするため実質は初回のみ到達)
    if (!rateCache.consumeLimit(`imgpr:${getPeerIp(c)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_SEC)) {
      return c.text("Too Many Requests", 429);
    }

    const search = new URLSearchParams();
    for (const key of ["size", "publisher_restricted", "passthrough"]) {
      const value = c.req.query(key);
      if (value !== undefined && value.length <= 32) search.set(key, value);
    }
    const qs = search.toString();
    const cacheKey = `${relPath}${qs ? `?${qs}` : ""}`;

    const cached = cacheGet(cacheKey);
    if (cached) {
      return new Response(cached.body, {
        status: 200,
        headers: {
          "Content-Type": cached.contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    const fetched = await fetchUpstream(cacheKey);
    if (!fetched) return c.text("Not Found", 404);

    if (fetched.cacheable)
      cacheSet(cacheKey, { body: fetched.body, contentType: fetched.contentType, expiresAt: Date.now() + CACHE_TTL_MS });
    return new Response(fetched.body, {
      status: 200,
      headers: {
        "Content-Type": fetched.contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  });
}
