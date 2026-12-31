import { resolveLegacyRedirect } from './domain/legacy-redirects';
import {
  createMovedVenueResolver,
  isVenuePagePath,
  parseVenuePathTuples,
  type MovedVenueResolver,
} from './domain/moved-venue-redirects';

export interface Env {
  DB: {
    prepare: (query: string) => {
      bind: (...args: unknown[]) => {
        first: <T = unknown>() => Promise<T | null>;
        all: <T = unknown>() => Promise<{ results: T[] }>;
        run: () => Promise<{ success: boolean; meta?: unknown }>;
      };
      first: <T = unknown>() => Promise<T | null>;
      all: <T = unknown>() => Promise<{ results: T[] }>;
      run: () => Promise<{ success: boolean; meta?: unknown }>;
    };
  };
  ASSETS?: {
    fetch: (request: Request | string) => Promise<Response>;
  };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  // GET or HEAD /api/health or /api/health.json (readiness check for monitoring)
  if ((request.method === 'GET' || request.method === 'HEAD') && (path === '/api/health' || path === '/api/health.json')) {
    try {
      const row = await env.DB.prepare('SELECT COUNT(*) as c FROM venues').first<{ c: number }>();
      const body = request.method === 'HEAD' ? null : JSON.stringify({
        ok: true,
        dbConnected: true,
        venuesCount: row?.c ?? 0,
        timestamp: new Date().toISOString(),
      });
      return new Response(body, {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      const body = request.method === 'HEAD' ? null : JSON.stringify({
        ok: false,
        dbConnected: false,
        error: err instanceof Error ? err.message : String(err),
      });
      return new Response(body, {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
  }

  // POST /api/clicks
  if (request.method === 'POST' && path === '/api/clicks') {
    try {
      const body = await request.json() as {
        venueId?: string;
        clickTargetType?: string;
        clickDate?: string;
      };

      if (!body.venueId || !body.clickTargetType) {
        return new Response(
          JSON.stringify({ ok: false, errorMessage: 'Missing venueId or clickTargetType' }),
          {
            status: 400,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          }
        );
      }

      const clickDate = body.clickDate || new Date().toISOString().slice(0, 10);
      await env.DB.prepare(
        `INSERT INTO outbound_click_daily_counts (click_date, venue_id, click_target_type, clicks_count)
         VALUES (?, ?, ?, 1)
         ON CONFLICT(click_date, venue_id, click_target_type)
         DO UPDATE SET clicks_count = clicks_count + 1`
      )
        .bind(clickDate, body.venueId, body.clickTargetType)
        .run();

      return new Response(
        JSON.stringify({ ok: true, recorded: true }),
        {
          status: 200,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        }),
        {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }
  }

  return new Response(JSON.stringify({ error: 'Endpoint not found' }), {
    status: 404,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
};

/** Built by src/pages/data/venue-paths.json.ts from the same venue rows as the venue pages. */
const VENUE_PATH_INDEX = '/data/venue-paths.json';
const movedVenueResolvers = new WeakMap<object, Promise<MovedVenueResolver | null>>();

/** Loads the venue index once per assets binding; a failed load is retried on a later request. */
async function loadMovedVenueResolver(env: Env, origin: string): Promise<MovedVenueResolver | null> {
  const assets = env.ASSETS;
  if (!assets) return null;

  let pending = movedVenueResolvers.get(assets);
  if (!pending) {
    pending = assets
      .fetch(new Request(new URL(VENUE_PATH_INDEX, origin)))
      .then(async (res) => (res.ok ? parseVenuePathTuples(await res.json()) : null))
      .then((tuples) => (tuples ? createMovedVenueResolver(tuples) : null))
      .catch(() => null);
    movedVenueResolvers.set(assets, pending);
  }

  const resolver = await pending;
  if (!resolver) movedVenueResolvers.delete(assets);
  return resolver;
}

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) {
      headers.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const forwardedProto = request.headers.get('x-forwarded-proto');
    const isPlainHttp = url.protocol === 'http:' || forwardedProto === 'http';
    const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    const needsHttps = !isLocalhost && isPlainHttp;
    const isWww = url.hostname === 'www.zwemkaart.nl';
    const hasTrailingSlash = url.pathname.length > 1 && url.pathname.endsWith('/');
    const pathWithoutSlash = hasTrailingSlash ? url.pathname.replace(/\/+$/, '') : url.pathname;
    const legacyTarget =
      resolveLegacyRedirect(pathWithoutSlash) ??
      (isVenuePagePath(pathWithoutSlash)
        ? ((await loadMovedVenueResolver(env, url.origin))?.(pathWithoutSlash) ?? null)
        : null);

    // Single-hop 301 Permanent Redirect: enforce HTTPS, canonical apex host, drop-trailing-slash,
    // and move renamed (legacy) or moved venue URLs to their current page
    if (needsHttps || isWww || hasTrailingSlash || legacyTarget) {
      const canonicalUrl = new URL(url.toString());
      if (needsHttps || isWww) {
        canonicalUrl.protocol = 'https:';
      }
      if (isWww) {
        canonicalUrl.hostname = 'zwemkaart.nl';
      }
      canonicalUrl.pathname = legacyTarget ?? pathWithoutSlash;
      return new Response(null, {
        status: 301,
        headers: {
          Location: canonicalUrl.toString(),
          ...SECURITY_HEADERS,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (url.pathname.startsWith('/api/')) {
      const apiRes = await handleApiRequest(request, env);
      return withSecurityHeaders(apiRes);
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      return withSecurityHeaders(assetRes);
    }

    return withSecurityHeaders(new Response('Not found', { status: 404 }));
  },
};
