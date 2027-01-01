// A small Prometheus text-format registry.
const BUCKETS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5];

export function createMetrics() {
  const requests = new Map();
  const buckets = BUCKETS.map(() => 0);
  let sum = 0;
  let count = 0;
  let tickets = 0;
  let failedLogins = 0;
  return {
    observe(method, route, status, seconds) {
      const key = `method="${method}",route="${route}",status="${status}"`;
      requests.set(key, (requests.get(key) ?? 0) + 1);
      BUCKETS.forEach((b, i) => { if (seconds <= b) buckets[i] += 1; });
      sum += seconds;
      count += 1;
    },
    ticketCreated: () => { tickets += 1; },
    loginFailed: () => { failedLogins += 1; },
    text() {
      return [
        '# TYPE http_requests_total counter',
        ...[...requests].map(([k, v]) => `http_requests_total{${k}} ${v}`),
        '# TYPE http_request_duration_seconds histogram',
        ...BUCKETS.map((b, i) => `http_request_duration_seconds_bucket{le="${b}"} ${buckets[i]}`),
        `http_request_duration_seconds_bucket{le="+Inf"} ${count}`,
        `http_request_duration_seconds_sum ${sum}`,
        `http_request_duration_seconds_count ${count}`,
        '# TYPE citadel_tickets_created_total counter', `citadel_tickets_created_total ${tickets}`,
        '# TYPE citadel_login_failures_total counter', `citadel_login_failures_total ${failedLogins}`,
        '# TYPE process_resident_memory_bytes gauge', `process_resident_memory_bytes ${process.memoryUsage().rss}`,
      ].join('\n') + '\n';
    },
  };
}
