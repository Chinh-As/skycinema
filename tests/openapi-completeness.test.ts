import { describe, expect, it, vi, afterEach } from 'vitest';
import { openapi as core } from '../services/core/src/openapi';
import { openapi as payment } from '../services/payment/src/openapi';
import { openapi as notification } from '../services/notification/src/openapi';
import { completeOpenApi } from '../packages/service-kit/src/openapi';

afterEach(() => vi.unstubAllEnvs());
describe('published API contract completeness', () => {
  it.each([
    ['core', core],
    ['payment', payment],
    ['notification', notification],
  ] as const)(
    '%s operations have unique IDs, success/redirects and explicit inherited security',
    (_name, document) => {
      const seen = new Set<string>();
      expect(document.servers?.length).toBeGreaterThan(0);
      expect(document.security).toEqual([]);
      for (const item of Object.values(document.paths ?? {})) {
        for (const method of [
          'get',
          'post',
          'patch',
          'put',
          'delete',
        ] as const) {
          const operation = item?.[method];
          if (!operation) continue;
          expect(operation.operationId).toBeTruthy();
          expect(seen.has(operation.operationId!)).toBe(false);
          seen.add(operation.operationId!);
          expect(
            Object.keys(operation.responses ?? {}).some((s) =>
              /^[23]\d\d$/.test(s),
            ),
          ).toBe(true);
        }
      }
    },
  );
  it('documents email enqueue and ownership-protected simulation instead of omitting their security', () => {
    expect(
      notification.paths?.['/api/v1/notifications/emails']?.post?.responses?.[
        '202'
      ],
    ).toBeDefined();
    expect(
      core.paths?.[
        '/api/v1/bookings/{bookingId}/payments/{paymentTransactionId}/simulate'
      ]?.post?.security,
    ).toEqual([{ bearerAuth: [] }, { guestSessionCookie: [] }]);
  });
  it('strict transport documents JWT AND the shared secret, not either credential alone', () => {
    vi.stubEnv('SERVICE_AUTH_MODE', 'ed25519');
    const doc = completeOpenApi(structuredClone(payment));
    expect(
      doc.paths?.['/api/v1/payments/transactions']?.post?.security,
    ).toEqual([{ CoreServiceSecret: [], ServiceJWT: [] }]);
  });
  it('keeps OAuth 302 responses and real outbound callback schemas', () => {
    expect(
      core.paths?.['/api/v1/auth/google']?.get?.responses?.['302'],
    ).toBeDefined();
    expect(payment.webhooks?.paymentResult).toBeDefined();
    expect(payment.webhooks?.refundResult).toBeDefined();
  });
});
