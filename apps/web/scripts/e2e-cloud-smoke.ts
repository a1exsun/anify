const baseUrlRaw = process.env.E2E_BASE_URL?.trim();
const apiStatusUrl = process.env.E2E_API_STATUS_URL?.trim();
const configuredRoutePath = process.env.E2E_ROUTE_PATH?.trim() || "/login";
const routePaths = [...new Set([configuredRoutePath, "/login", "/register"])];
const readyAttempts = readPositiveIntegerEnv("E2E_READY_ATTEMPTS", 8);
const readyDelayMs = readPositiveIntegerEnv("E2E_READY_DELAY_MS", 5000);
const accessClientId =
  process.env.E2E_CF_ACCESS_CLIENT_ID?.trim() || process.env.CF_ACCESS_CLIENT_ID?.trim();
const accessClientSecret =
  process.env.E2E_CF_ACCESS_CLIENT_SECRET?.trim() || process.env.CF_ACCESS_CLIENT_SECRET?.trim();
const accessToken = process.env.E2E_CF_ACCESS_TOKEN?.trim() || process.env.CF_ACCESS_TOKEN?.trim();

if (!baseUrlRaw) {
  console.error("[e2e:cloud] Missing E2E_BASE_URL.");
  process.exit(1);
}

const baseUrl = baseUrlRaw.endsWith("/") ? baseUrlRaw : `${baseUrlRaw}/`;

if ((accessClientId && !accessClientSecret) || (!accessClientId && accessClientSecret)) {
  console.error(
    "[e2e:cloud] Set both E2E_CF_ACCESS_CLIENT_ID and E2E_CF_ACCESS_CLIENT_SECRET, or neither.",
  );
  process.exit(1);
}

if (accessToken && (accessClientId || accessClientSecret)) {
  console.error(
    "[e2e:cloud] Set either Cloudflare Access service-token headers or a Cloudflare Access JWT, not both.",
  );
  process.exit(1);
}

const requestHeaders = new Headers();
if (accessClientId && accessClientSecret) {
  requestHeaders.set("CF-Access-Client-Id", accessClientId);
  requestHeaders.set("CF-Access-Client-Secret", accessClientSecret);
} else if (accessToken) {
  requestHeaders.set("cf-access-token", accessToken);
}

function readPositiveIntegerEnv(name: string, fallback: number) {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) {
    throw new Error(`Expected ${name} to be a positive integer, got "${raw}"`);
  }

  return value;
}

function sleep(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function fetchResponse(url: string, acceptedStatuses: number[]) {
  const response = await fetch(url, { headers: requestHeaders, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location") || "<missing location>";
    const authenticate = response.headers.get("www-authenticate") || "";
    if (isCloudflareAccessRedirect(location, authenticate)) {
      throw new Error(
        `Cloudflare Access redirect ${response.status} for ${url}; configure E2E_CF_ACCESS_CLIENT_ID and E2E_CF_ACCESS_CLIENT_SECRET, CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET, or E2E_CF_ACCESS_TOKEN.`,
      );
    }
    throw new Error(`Unexpected redirect ${response.status} for ${url} to ${location}`);
  }

  if (!acceptedStatuses.includes(response.status)) {
    throw new Error(`Unexpected status ${response.status} for ${url}`);
  }

  return response;
}

function isCloudflareAccessRedirect(location: string, authenticate: string) {
  return (
    location.includes("cloudflareaccess.com/cdn-cgi/access/login") ||
    authenticate.includes("Cloudflare-Access")
  );
}

async function fetchText(url: string, acceptedStatuses: number[]) {
  const response = await fetchResponse(url, acceptedStatuses);
  return {
    contentType: response.headers.get("content-type") || "",
    text: await response.text(),
  };
}

async function fetchOk(url: string, acceptedStatuses: number[]) {
  await fetchResponse(url, acceptedStatuses);
}

async function withReadinessRetry<T>(label: string, task: () => Promise<T>) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= readyAttempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === readyAttempts) {
        break;
      }

      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `[e2e:cloud] ${label} not ready yet (attempt ${attempt}/${readyAttempts}): ${message}`,
      );
      await sleep(readyDelayMs);
    }
  }

  throw lastError;
}

async function verifyAppShellAssetsAndServiceWorker() {
  const root = await fetchText(baseUrl, [200]);
  if (!root.contentType.includes("text/html") || !root.text.includes('id="root"')) {
    throw new Error(`App shell check failed for ${baseUrl}`);
  }

  const assetUrls = [...root.text.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
    .map((match) => new URL(match[1], baseUrl).toString())
    .slice(0, 6);

  if (assetUrls.length === 0) {
    throw new Error("No JS/CSS assets discovered in app shell HTML.");
  }

  for (const assetUrl of assetUrls) {
    await fetchOk(assetUrl, [200]);
  }

  const serviceWorkerUrl = new URL("sw.js", baseUrl).toString();
  const serviceWorker = await fetchText(serviceWorkerUrl, [200]);
  if (!serviceWorker.contentType.includes("javascript")) {
    throw new Error(`Service worker content type check failed for ${serviceWorkerUrl}`);
  }

  for (const assetUrl of assetUrls) {
    const assetPath = new URL(assetUrl).pathname.replace(/^\//, "");
    if (!serviceWorker.text.includes(assetPath)) {
      throw new Error(`Service worker does not precache the current app asset ${assetPath}`);
    }
  }
}

await withReadinessRetry(
  "app shell, static assets, and service worker",
  verifyAppShellAssetsAndServiceWorker,
);

for (const routePath of routePaths) {
  const routeUrl = new URL(routePath.replace(/^\//, ""), baseUrl).toString();
  const route = await withReadinessRetry(`spa fallback ${routePath}`, () =>
    fetchText(routeUrl, [200]),
  );
  if (!route.contentType.includes("text/html") || !route.text.includes('id="root"')) {
    throw new Error(`SPA fallback check failed for ${routeUrl}`);
  }
}

if (apiStatusUrl) {
  await fetchOk(apiStatusUrl, [200, 401, 403]);
}

console.log("[e2e:cloud] Smoke checks passed.");
