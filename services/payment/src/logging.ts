// Header names in Node's request object are lowercase.
export const PAYMENT_LOG_REDACT_PATHS = [
  'req.body.signature',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-service-secret"]',
  'req.headers["x-service-token"]',
  'req.headers["x-payment-signature"]',
  'req.headers["x-metrics-token"]',
  'res.headers["set-cookie"]',
];
