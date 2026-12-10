// Header names in Node's request object are lowercase.
export const PAYMENT_LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-service-secret"]',
  'req.headers["x-service-token"]',
  'res.headers["set-cookie"]',
];
