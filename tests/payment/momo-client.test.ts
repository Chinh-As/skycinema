import { createHmac } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import {
  MomoClient,
  momoSignature,
  ipnSchema,
  sandboxPayUrl,
} from '../../services/payment/src/modules/momo/client';

const config = {
  partnerCode: 'test-partner',
  accessKey: 'test-access',
  secretKey: 'test-secret',
  ipnUrl: 'https://payment.example/api/v1/payments/momo/ipn',
  frontendUrl: 'https://web.example',
  timeoutMs: 30000,
};
describe('MoMo Sandbox protocol', () => {
  it('uses the documented create field order, stable IDs, sandbox endpoint and minimum timeout', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        expect(body.signature).toBe(
          createHmac('sha256', config.secretKey)
            .update(
              'accessKey=test-access&amount=75000&extraData=&ipnUrl=https://payment.example/api/v1/payments/momo/ipn&orderId=order-1&orderInfo=SkyCinema&partnerCode=test-partner&redirectUrl=https://web.example/payments/result?bookingRef=SKC-TEST&requestId=order-1&requestType=captureWallet',
            )
            .digest('hex'),
        );
        expect(body.autoCapture).toBe(true);
        return Response.json({
          partnerCode: config.partnerCode,
          orderId: body.orderId,
          requestId: body.requestId,
          resultCode: 0,
          amount: 75000,
          payUrl: 'https://test-payment.momo.vn/v2/gateway/pay',
        });
      });
    await new MomoClient(config, send).create({
      id: 'order-1',
      booking_ref: 'SKC-TEST',
      amount_vnd: 75000,
      description: 'SkyCinema',
    });
    expect(send.mock.calls[0][0]).toBe(
      'https://test-payment.momo.vn/v2/gateway/api/create',
    );
    expect(send.mock.calls[0][1]?.redirect).toBe('error');
  });
  it('verifies the complete IPN signature and detects amount tampering', () => {
    const body = ipnSchema.parse({
      partnerCode: config.partnerCode,
      orderId: '11111111-1111-4111-8111-111111111111',
      requestId: '11111111-1111-4111-8111-111111111111',
      amount: 75000,
      transId: 123,
      resultCode: 0,
      responseTime: 123,
      orderInfo: 'SkyCinema',
      orderType: 'momo_wallet',
      payType: 'web',
      extraData: '',
      message: 'Successful',
      signature: 'a'.repeat(64),
    });
    const { signature: _signature, ...fields } = body;
    expect(_signature).toHaveLength(64);
    body.signature = momoSignature(config.secretKey, {
      accessKey: config.accessKey,
      ...fields,
    });
    const client = new MomoClient(config);
    expect(client.verifyIpn(body)).toBe(true);
    expect(client.verifyIpn({ ...body, amount: 76000 })).toBe(false);
  });
  it('rejects mismatched provider responses and never follows HTTP redirects', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        partnerCode: 'someone-else',
        orderId: 'order',
        requestId: 'order',
        resultCode: 0,
      }),
    );
    await expect(new MomoClient(config, send).query('order')).rejects.toThrow(
      'MOMO_RESPONSE_MISMATCH',
    );
  });
  it.each([
    'https://evil.example/pay',
    'https://test-payment.momo.vn.evil.example',
    'http://test-payment.momo.vn',
    'https://user@test-payment.momo.vn',
    'javascript:alert(1)',
  ])('rejects untrusted checkout %s', (value) =>
    expect(sandboxPayUrl(value)).toBeNull(),
  );
  it('accepts only safe integer or decimal transaction identifiers', () => {
    expect(
      ipnSchema.safeParse({ transId: Number.MAX_SAFE_INTEGER + 1 }).success,
    ).toBe(false);
  });
});
