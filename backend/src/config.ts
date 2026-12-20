import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dns from "node:dns/promises";
import dotenv from "dotenv";
import ipaddr from "ipaddr.js";

export class ConfigError extends Error {}

export type CidrRange = [ipaddr.IPv4 | ipaddr.IPv6, number];

const BASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PROD_ALLOWED_ORIGINS: string[] = [];
const DEV_ALLOWED_ORIGINS = ["http://localhost:4321", "http://127.0.0.1:4321"];

/** 追加で許可するオリジン (カンマ区切り)。マルチギルドで独自ドメインを使う場合に設定する */
function allowedOriginsFromEnv(): string[] {
  return (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

// これらのHostはギルドDomainsが未登録でも既定ギルドへフォールバックする (過渡期互換)
const DEFAULT_GUILD_HOSTS = ["localhost", "127.0.0.1", "::1", "discord-analytics-backend"];

export interface AIConfig {
  /** DeepSeek APIキー。未設定ならAI機能は無効 (503) */
  apiKey: string;
  model: string;
  baseUrl: string;
  /** agentコンテナのUnix socket。空ならrun_commandはローカル実行 (開発用) */
  agentSocket: string;
  /** trueなら管理者セッションのみ利用可能 (既定true。公開する場合は明示的にfalseを設定) */
  requireAdmin: boolean;
  /** IPごとの10分あたりメッセージ上限 */
  rateLimitPer10Min: number;
  /** IPごとの1日あたりメッセージ上限 (APIコスト対策) */
  dailyLimitPerIp: number;
  /** サイト全体の1日あたりメッセージ上限 (サーキットブレーカー) */
  dailyLimitGlobal: number;
}

export interface AppConfig {
  ai: AIConfig;
  guildId: string;
  defaultGuildHosts: Set<string>;
  /** 公開サイトのリクエストHost (ウォーマーの内部リクエストがギルド解決に使う) */
  publicHost: string;
  dbDsn: string;
  /** AI db_query専用DSN (analyticsテーブルのみSELECT可能なロール)。未設定ならdbDsnへフォールバック */
  aiDbDsn: string;
  apiSecret: string;
  /** Caddy on-demand TLS askエンドポイントの共有トークン。空ならtoken認証を無効化 */
  caddyAskToken: string;
  adminSessionSecret: string;
  adminPasswordHash: string;
  enableApiDocs: boolean;
  allowedOrigins: string[];
  rateLimitWindow: number;
  maxRequests: number;
  botMaxRequests: number;
  dbRateLimitWindow: number;
  dbMaxRequests: number;
  dbBotMaxRequests: number;
  blockDuration: number;
  trustCloudflareProxy: boolean;
  cloudflareTrustedProxyCidrs: CidrRange[];
  adminLoginGlobalLimit: number;
  cacheSizeLimitBytes: number;
}

export interface ConfigLoadOptions {
  inContainer?: boolean;
  canResolveHostDockerInternal?: () => Promise<boolean>;
}

function intEnv(raw: string | undefined, fallback: number): number {
  const value = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}

async function defaultCanResolveHostDockerInternal(): Promise<boolean> {
  try {
    await dns.lookup("host.docker.internal");
    return true;
  } catch {
    return false;
  }
}

export async function adjustDbDsn(dsn: string, options: ConfigLoadOptions = {}): Promise<string> {
  const inContainer = options.inContainer ?? fs.existsSync("/.dockerenv");
  const localDbPort = process.env.LOCAL_DB_PORT ?? "5433";
  const canResolve = options.canResolveHostDockerInternal ?? defaultCanResolveHostDockerInternal;

  let parsed: URL;
  try {
    parsed = new URL(dsn);
  } catch {
    return dsn;
  }

  let host = parsed.hostname.replace(/^\[|\]$/g, "");
  let port = parsed.port || null;

  if (!inContainer) {
    if (host === "postgres-db") {
      host = "localhost";
      port = localDbPort;
    } else if (host === "localhost") {
      host = "127.0.0.1";
    } else {
      return dsn;
    }
  } else if (host === "localhost" || host === "127.0.0.1") {
    if (await canResolve()) {
      host = "host.docker.internal";
    } else {
      console.warn("Container database host is not resolvable. Keeping original DSN.");
      return dsn;
    }
  } else {
    return dsn;
  }

  parsed.hostname = host;
  if (port) parsed.port = port;
  return parsed.toString();
}

export function parseTrustedProxyCidrs(rawValue: string): CidrRange[] {
  const networks: CidrRange[] = [];
  for (const part of rawValue.split(",")) {
    const cidr = part.trim();
    if (!cidr) continue;
    let parsed: CidrRange | null = null;
    try {
      parsed = ipaddr.parseCIDR(cidr) as CidrRange;
    } catch {
      parsed = null;
    }
    if (!parsed) {
      throw new ConfigError(`Invalid CIDR in CLOUDFLARE_TRUSTED_PROXY_CIDRS: ${cidr}`);
    }
    networks.push(parsed);
  }
  return networks;
}

export function isTrustedProxy(peerIp: string, cidrs: CidrRange[]): boolean {
  let address: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    address = ipaddr.parse(peerIp);
  } catch {
    return false;
  }
  return cidrs.some((range) => {
    try {
      return address.match(range);
    } catch {
      return false;
    }
  });
}

export function getClientIp(
  peerIp: string,
  cfHeader: string | undefined,
  trustCloudflareProxy: boolean,
  cidrs: CidrRange[],
  trustedPeer = false,
): string {
  // CF-Connecting-IPは「直近の非信頼ホップがCloudflareエッジ」の場合のみ採用する。
  // Caddy直達 (CF経由でない) トラフィックではpeerIpが実クライアント自身になるため、
  // 攻撃者がCF-Connecting-IPを偽装しても採用されない。
  if (trustCloudflareProxy && isTrustedProxy(peerIp, cidrs)) {
    const cloudflareIp = (cfHeader ?? "").trim();
    if (cloudflareIp) {
      try {
        return ipaddr.parse(cloudflareIp).toString();
      } catch {
        console.warn(`Ignored invalid CF-Connecting-IP from trusted proxy ${peerIp}`);
      }
    }
  }
  return peerIp;
}

function readEnvFile(filePath: string): Record<string, string> {
  try {
    return dotenv.parse(fs.readFileSync(filePath));
  } catch {
    return {};
  }
}

export async function loadConfig(options: ConfigLoadOptions = {}): Promise<AppConfig> {
  dotenv.config();
  const localEnv = readEnvFile(path.join(BASE_DIR, ".env"));
  const applicationSecret = (name: string): string =>
    (localEnv[name] || process.env[name] || "").trim();

  let rawDsn = process.env.DB_DSN;
  if (!rawDsn) {
    const rootDir = path.dirname(BASE_DIR);
    const botEnvPath = fs.existsSync(path.join(rootDir, "Bot", ".env"))
      ? path.join(rootDir, "Bot", ".env")
      : path.join(rootDir, "bot", ".env");
    const botEnv = readEnvFile(botEnvPath);
    for (const [key, value] of Object.entries(botEnv)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
    rawDsn = process.env.DB_DSN;
  }

  const apiSecret = applicationSecret("API_SECRET");
  const adminSessionSecret = applicationSecret("ADMIN_SESSION_SECRET");
  const adminPasswordHash = applicationSecret("ADMIN_PASSWORD_HASH");

  if (!rawDsn) throw new ConfigError("ERROR: DB_DSN not found.");
  if (apiSecret.length < 32) {
    throw new ConfigError("ERROR: API_SECRET must be set to at least 32 characters.");
  }
  if (adminSessionSecret.length < 32) {
    throw new ConfigError("ERROR: ADMIN_SESSION_SECRET must be set to at least 32 characters.");
  }
  if (!/^pbkdf2-sha256\$600000\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(adminPasswordHash)) {
    throw new ConfigError(
      "ERROR: ADMIN_PASSWORD_HASH must be a PBKDF2-SHA256 hash generated by scripts/generate_admin_password_hash.",
    );
  }

  // グローバル上限は分散ブルートフォースのサーキットブレーカー。低すぎると
  // 攻撃者が意図的に上限を消費して全員のログインを10分間ロックできる (DoS)。
  // 通常はIPごとの5回/10分で十分に抑えられるため、グローバルは余裕を持たせる。
  const adminLoginGlobalLimit = intEnv(process.env.ADMIN_LOGIN_GLOBAL_LIMIT, 200);
  if (adminLoginGlobalLimit < 1) {
    throw new ConfigError("ADMIN_LOGIN_GLOBAL_LIMIT must be positive.");
  }

  let cloudflareTrustedProxyCidrs: CidrRange[];
  try {
    cloudflareTrustedProxyCidrs = parseTrustedProxyCidrs(
      process.env.CLOUDFLARE_TRUSTED_PROXY_CIDRS ?? "",
    );
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError(String(error));
  }

  const trustCloudflareProxy =
    (process.env.TRUST_CLOUDFLARE_PROXY ?? "false").toLowerCase() === "true";
  if (trustCloudflareProxy && cloudflareTrustedProxyCidrs.length === 0) {
    console.warn(
      "TRUST_CLOUDFLARE_PROXY is enabled without CLOUDFLARE_TRUSTED_PROXY_CIDRS; " +
        "CF-Connecting-IP will not be trusted.",
    );
  }

  const aiEnabled = (process.env.AI_ENABLED ?? "true").toLowerCase() !== "false";
  const ai: AIConfig = {
    apiKey: aiEnabled ? applicationSecret("DEEPSEEK_API_KEY") : "",
    model: (process.env.AI_MODEL || "deepseek-chat").trim(),
    baseUrl: (process.env.AI_BASE_URL || "https://api.deepseek.com").trim(),
    agentSocket: (process.env.AI_AGENT_SOCKET || "").trim(),
    /** 共有DBで他アプリのテーブルを読ませないため、既定は管理者限定 (secure by default) */
    requireAdmin: (process.env.AI_REQUIRE_ADMIN ?? "true").toLowerCase() !== "false",
    rateLimitPer10Min: intEnv(process.env.AI_RATE_LIMIT_PER_10MIN, 20),
    dailyLimitPerIp: intEnv(process.env.AI_DAILY_LIMIT_PER_IP, 100),
    dailyLimitGlobal: intEnv(process.env.AI_DAILY_LIMIT_GLOBAL, 1000),
  };

  return {
    ai,
    guildId: (localEnv.GUILD_ID || process.env.GUILD_ID || "").trim(),
    defaultGuildHosts: new Set(
      (process.env.DEFAULT_GUILD_HOSTS || DEFAULT_GUILD_HOSTS.join(","))
        .split(",")
        .map((host) => host.trim().toLowerCase())
        .filter((host) => host.length > 0),
    ),
    publicHost: (process.env.PUBLIC_REQUEST_HOST || "").trim(),
    dbDsn: await adjustDbDsn(rawDsn, options),
    aiDbDsn: process.env.AI_DB_DSN ? await adjustDbDsn(process.env.AI_DB_DSN, options) : "",
    apiSecret,
    caddyAskToken: (process.env.CADDY_ASK_TOKEN || "").trim(),
    adminSessionSecret,
    adminPasswordHash,
    enableApiDocs: (process.env.ENABLE_API_DOCS ?? "false").toLowerCase() === "true",
    allowedOrigins:
      (process.env.NODE_ENV ?? (options.inContainer ? "production" : "development")) ===
      "production"
        ? [...PROD_ALLOWED_ORIGINS, ...allowedOriginsFromEnv()]
        : [...PROD_ALLOWED_ORIGINS, ...DEV_ALLOWED_ORIGINS, ...allowedOriginsFromEnv()],
    rateLimitWindow: intEnv(process.env.RATE_LIMIT_WINDOW, 10),
    maxRequests: intEnv(process.env.RATE_LIMIT_MAX_REQUESTS, 900),
    botMaxRequests: intEnv(process.env.RATE_LIMIT_BOT_MAX_REQUESTS, 4500),
    dbRateLimitWindow: intEnv(process.env.DB_RATE_LIMIT_WINDOW, 60),
    dbMaxRequests: intEnv(process.env.DB_RATE_LIMIT_MAX_REQUESTS, 675),
    dbBotMaxRequests: intEnv(process.env.DB_RATE_LIMIT_BOT_MAX_REQUESTS, 2700),
    blockDuration: intEnv(process.env.RATE_LIMIT_BLOCK_DURATION, 600),
    trustCloudflareProxy,
    cloudflareTrustedProxyCidrs,
    adminLoginGlobalLimit,
    cacheSizeLimitBytes: intEnv(process.env.CACHE_SIZE_LIMIT_BYTES, 256 * 1024 * 1024),
  };
}
