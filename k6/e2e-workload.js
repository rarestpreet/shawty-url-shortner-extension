import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
const DURATION = __ENV.DURATION || '15s';
const RPS = parseInt(__ENV.RPS || '20', 10);
const PEAK_VUS = parseInt(__ENV.PEAK_VUS || '30', 10);
const RUN_ID = `${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;

// Custom outcome metrics
const outcomeAllowed = new Counter('outcome_allowed');
const outcomeRateLimited = new Counter('outcome_rate_limited');
const outcomeBadRequest = new Counter('outcome_bad_request');
const outcomeUnauthorized = new Counter('outcome_unauthorized');
const outcomeNotFound = new Counter('outcome_not_found');
const outcomeServerError = new Counter('outcome_server_error');
const outcomeUnexpected = new Counter('outcome_unexpected');

const latencyHealth = new Trend('latency_health', true);
const latencyShorten = new Trend('latency_shorten', true);
const latencyRedirect = new Trend('latency_redirect', true);

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  scenarios: {
    health_check: {
      executor: 'constant-arrival-rate',
      rate: Math.max(5, Math.floor(RPS * 0.2)),
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 5,
      maxVUs: 15,
      exec: 'scenarioHealthCheck',
      tags: { scenario: 'health_check' },
    },
    guest_shorten_flow: {
      executor: 'constant-arrival-rate',
      rate: Math.max(5, Math.floor(RPS * 0.4)),
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 10,
      maxVUs: 30,
      exec: 'scenarioGuestShorten',
      tags: { scenario: 'guest_shorten_flow' },
    },
    redirect_traffic: {
      executor: 'constant-arrival-rate',
      rate: Math.max(5, Math.floor(RPS * 0.3)),
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 10,
      maxVUs: 30,
      exec: 'scenarioRedirect',
      tags: { scenario: 'redirect_traffic' },
    },
    rate_limiting_guest: {
      executor: 'per-vu-iterations',
      vus: 2,
      iterations: 8,
      maxDuration: '10s',
      exec: 'scenarioRateLimiting',
      tags: { scenario: 'rate_limiting_guest' },
    },
    input_validation_abuse: {
      executor: 'constant-arrival-rate',
      rate: Math.max(2, Math.floor(RPS * 0.1)),
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 4,
      maxVUs: 10,
      exec: 'scenarioInputValidation',
      tags: { scenario: 'input_validation_abuse' },
    },
    security_auth_abuse: {
      executor: 'per-vu-iterations',
      vus: 2,
      iterations: 5,
      maxDuration: '10s',
      exec: 'scenarioAuthAbuse',
      tags: { scenario: 'security_auth_abuse' },
    },
    load_spike: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '3s', target: PEAK_VUS },
        { duration: '5s', target: PEAK_VUS },
        { duration: '3s', target: 2 },
      ],
      exec: 'scenarioSpike',
      tags: { scenario: 'load_spike' },
    },
  },
  thresholds: {
    'outcome_server_error': ['count==0'],
    'http_req_duration{scenario:health_check}': ['p(95)<100', 'p(99)<250'],
    'http_req_duration{scenario:guest_shorten_flow}': ['p(95)<250', 'p(99)<500'],
    'http_req_duration{scenario:redirect_traffic}': ['p(95)<150', 'p(99)<300'],
    'checks': ['rate>0.95'],
  },
};

export function setup() {
  const healthRes = http.get(`${BASE_URL}/api/health`, {
    headers: { Accept: 'application/json' },
    tags: { endpoint: 'health', scenario: 'setup' },
  });

  if (healthRes.status !== 200) {
    throw new Error(`Health check failed during setup: HTTP ${healthRes.status} body: ${healthRes.body}`);
  }

  // Pre-seed a link for redirection scenarios
  const seedPayload = JSON.stringify({
    url: 'https://developer.chrome.com/docs/extensions/mv3/architecture-overview/',
    includeQr: false,
  });

  const seedRes = http.post(`${BASE_URL}/api/shorten`, seedPayload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Guest-ID': `setup_${RUN_ID}`,
    },
    tags: { endpoint: 'shorten', scenario: 'setup' },
  });

  let seedCode = null;
  if (seedRes.status === 201) {
    try {
      const data = seedRes.json();
      seedCode = (data.data && data.data.code) || data.code;
    } catch {
      // Seed code parsing fallback
    }
  }

  return {
    seedCode: seedCode || 'fallback_code',
    runId: RUN_ID,
  };
}

export function scenarioHealthCheck() {
  const res = http.get(`${BASE_URL}/api/health`, {
    headers: { Accept: 'application/json' },
    tags: { endpoint: 'health', scenario: 'health_check' },
  });

  latencyHealth.add(res.timings.duration);

  check(res, {
    'health returns 200': (r) => r.status === 200,
    'health body contains UP status': (r) => {
      try {
        const body = r.json();
        return body.status === 'UP' && body.database === 'CONNECTED';
      } catch {
        return false;
      }
    },
  });

  if (res.status === 200) {
    outcomeAllowed.add(1);
  } else if (res.status >= 500) {
    outcomeServerError.add(1);
  } else {
    outcomeUnexpected.add(1);
  }
}

export function scenarioGuestShorten() {
  const vuId = exec.vu.idInTest;
  const iter = exec.scenario.iterationInTest;
  const guestId = `guest_vu_${vuId}_${RUN_ID}`;
  const targetUrl = `https://example.com/deep/path/for/k6/load/testing/${RUN_ID}/vu/${vuId}/iter/${iter}`;

  const payload = JSON.stringify({
    url: targetUrl,
    includeQr: false,
  });

  const res = http.post(`${BASE_URL}/api/shorten`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Guest-ID': guestId,
    },
    tags: { endpoint: 'shorten', scenario: 'guest_shorten_flow' },
  });

  latencyShorten.add(res.timings.duration);

  check(res, {
    'shorten status is 201 or 429': (r) => r.status === 201 || r.status === 429,
    'shorten response contains json or rate limit message': (r) => {
      if (r.status === 201) {
        try {
          const body = r.json();
          return body.success === true && (body.data?.code != null || body.code != null);
        } catch {
          return false;
        }
      }
      return r.status === 429;
    },
  });

  if (res.status === 201) {
    outcomeAllowed.add(1);
  } else if (res.status === 429) {
    outcomeRateLimited.add(1);
  } else if (res.status >= 500) {
    outcomeServerError.add(1);
  } else {
    outcomeUnexpected.add(1);
  }
}

export function scenarioRedirect(data) {
  const code = data.seedCode;
  const res = http.get(`${BASE_URL}/${code}`, {
    headers: { Accept: 'text/html' },
    redirects: 0,
    tags: { endpoint: 'redirect', scenario: 'redirect_traffic' },
  });

  latencyRedirect.add(res.timings.duration);

  check(res, {
    'redirect returns 200 preview or 404 or 429': (r) => [200, 301, 302, 404, 429].includes(r.status),
    'redirect response contains destination or error': (r) => {
      if (r.status === 200) return r.body.includes('Redirecting') || r.body.includes('Shawty');
      if (r.status === 429) return r.body.includes('Rate Limit') || r.headers['Retry-After'] !== undefined;
      return true;
    },
  });

  if ([200, 301, 302].includes(res.status)) {
    outcomeAllowed.add(1);
  } else if (res.status === 429) {
    outcomeRateLimited.add(1);
  } else if (res.status === 404) {
    outcomeNotFound.add(1);
  } else if (res.status >= 500) {
    outcomeServerError.add(1);
  }
}

export function scenarioRateLimiting() {
  const dedicatedGuestId = `burst_limit_test_${RUN_ID}`;
  const payload = JSON.stringify({
    url: `https://example.com/quota-exhaustion-test-url-longer-than-35-characters/${RUN_ID}`,
    includeQr: false,
  });

  const res = http.post(`${BASE_URL}/api/shorten`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Guest-ID': dedicatedGuestId,
    },
    tags: { endpoint: 'shorten', scenario: 'rate_limiting_guest' },
  });

  check(res, {
    'burst request returns valid HTTP status': (r) => [201, 429].includes(r.status),
  });

  if (res.status === 201) {
    outcomeAllowed.add(1);
  } else if (res.status === 429) {
    outcomeRateLimited.add(1);
  } else if (res.status >= 500) {
    outcomeServerError.add(1);
  }
}

export function scenarioInputValidation() {
  // Test 1: URL length shorter than 35 characters
  const shortPayload = JSON.stringify({ url: 'https://tiny.cc/abc' });
  const resShort = http.post(`${BASE_URL}/api/shorten`, shortPayload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Guest-ID': `val_${RUN_ID}`,
    },
    tags: { endpoint: 'shorten_invalid', scenario: 'input_validation_abuse' },
  });

  check(resShort, {
    'under 35 chars rejected with 400 or 429': (r) => [400, 429].includes(r.status),
    'validation error never triggers 500': (r) => r.status < 500,
  });

  if (resShort.status === 400) {
    outcomeBadRequest.add(1);
  } else if (resShort.status === 429) {
    outcomeRateLimited.add(1);
  } else if (resShort.status >= 500) {
    outcomeServerError.add(1);
  }

  // Test 2: Missing url parameter
  const missingPayload = JSON.stringify({ includeQr: true });
  const resMissing = http.post(`${BASE_URL}/api/shorten`, missingPayload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Guest-ID': `val_${RUN_ID}`,
    },
    tags: { endpoint: 'shorten_missing', scenario: 'input_validation_abuse' },
  });

  check(resMissing, {
    'missing url rejected with 400 or 429': (r) => [400, 429].includes(r.status),
  });

  if (resMissing.status === 400) {
    outcomeBadRequest.add(1);
  } else if (resMissing.status === 429) {
    outcomeRateLimited.add(1);
  } else if (resMissing.status >= 500) {
    outcomeServerError.add(1);
  }
}

export function scenarioAuthAbuse() {
  // Attempt unauthenticated sync
  const syncPayload = JSON.stringify({ username: 'attacker', links: [] });
  const resSync = http.post(`${BASE_URL}/api/urls/sync`, syncPayload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    tags: { endpoint: 'sync_unauthenticated', scenario: 'security_auth_abuse' },
  });

  check(resSync, {
    'unauthenticated sync rejected with 401': (r) => r.status === 401,
  });

  if (resSync.status === 401) {
    outcomeUnauthorized.add(1);
  } else if (resSync.status >= 500) {
    outcomeServerError.add(1);
  }

  // Attempt sync with forged bearer token
  const resForged = http.post(`${BASE_URL}/api/urls/sync`, syncPayload, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': 'Bearer forged_invalid_jwt_token_payload',
    },
    tags: { endpoint: 'sync_forged', scenario: 'security_auth_abuse' },
  });

  check(resForged, {
    'forged token rejected with 401 or 403': (r) => [401, 403].includes(r.status),
  });

  if ([401, 403].includes(resForged.status)) {
    outcomeUnauthorized.add(1);
  } else if (resForged.status >= 500) {
    outcomeServerError.add(1);
  }
}

export function scenarioSpike(data) {
  const vuId = exec.vu.idInTest;
  const isRead = vuId % 2 === 0;

  if (isRead) {
    http.get(`${BASE_URL}/api/health`, {
      headers: { Accept: 'application/json' },
      tags: { endpoint: 'health', scenario: 'load_spike' },
    });
  } else {
    http.get(`${BASE_URL}/${data.seedCode}`, {
      headers: { Accept: 'text/html' },
      redirects: 0,
      tags: { endpoint: 'redirect', scenario: 'load_spike' },
    });
  }
  sleep(0.1);
}

export function teardown(data) {
  http.get(`${BASE_URL}/api/health`, {
    headers: { Accept: 'application/json' },
    tags: { endpoint: 'health', scenario: 'teardown' },
  });
}

export function handleSummary(data) {
  const summaryJson = JSON.stringify(data, null, 2);

  const totalReqs = data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0;
  const rps = data.metrics.http_reqs ? data.metrics.http_reqs.values.rate.toFixed(2) : '0';
  const durP95 = data.metrics.http_req_duration?.values?.['p(95)'] != null ? data.metrics.http_req_duration.values['p(95)'].toFixed(2) : 'N/A';
  const durP99 = data.metrics.http_req_duration?.values?.['p(99)'] != null ? data.metrics.http_req_duration.values['p(99)'].toFixed(2) : 'N/A';
  const serverErrors = data.metrics.outcome_server_error ? data.metrics.outcome_server_error.values.count : 0;
  const rateLimits = data.metrics.outcome_rate_limited ? data.metrics.outcome_rate_limited.values.count : 0;
  const allowed = data.metrics.outcome_allowed ? data.metrics.outcome_allowed.values.count : 0;
  const badReqs = data.metrics.outcome_bad_request ? data.metrics.outcome_bad_request.values.count : 0;
  const unauth = data.metrics.outcome_unauthorized ? data.metrics.outcome_unauthorized.values.count : 0;

  const textSummary = [
    '================================================================================',
    `Shawty End-to-End k6 Workload Summary (Run ID: ${RUN_ID})`,
    '================================================================================',
    `Total Requests:    ${totalReqs}`,
    `Throughput:        ${rps} req/s`,
    `Latency p95:       ${durP95} ms`,
    `Latency p99:       ${durP99} ms`,
    '--------------------------------------------------------------------------------',
    'Status & Outcome Breakdown:',
    `  Allowed (200/201):        ${allowed}`,
    `  Rate-Limited (429):       ${rateLimits}`,
    `  Bad Requests (400):       ${badReqs}`,
    `  Unauthorized (401/403):   ${unauth}`,
    `  Server Errors (5xx):      ${serverErrors}`,
    '================================================================================',
  ].join('\n');

  return {
    'stdout': textSummary + '\n',
    'k6/results/summary.json': summaryJson,
  };
}
