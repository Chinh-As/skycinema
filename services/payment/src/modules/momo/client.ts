import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { z } from 'zod';

const integer = z.number().int().safe();
const transId = z.union([
  integer.nonnegative().transform(String),
  z.string().regex(/^\d{1,20}$/),
]);
const responseSchema = z.object({
  partnerCode: z.string(),
  orderId: z.string(),
  requestId: z.string(),
  resultCode: integer,
  amount: integer.optional(),
  transId: transId.optional(),
  payUrl: z.string().optional(),
  refundTrans: z
    .array(
      z.object({
        orderId: z.string(),
        amount: integer,
        resultCode: integer,
        transId,
      }),
    )
    .optional(),
});
export const ipnSchema = z.object({
  partnerCode: z.string().max(100),
  orderId: z.string().uuid(),
  requestId: z.string().uuid(),
  amount: integer.min(1000).max(50_000_000),
  transId,
  resultCode: integer,
  responseTime: integer.nonnegative(),
  orderInfo: z.string().max(1000),
  orderType: z.string().max(100),
  payType: z.string().max(100),
  extraData: z.string().max(4000),
  message: z.string().max(1000),
  signature: z.string().regex(/^[a-f0-9]{64}$/i),
});
export type MomoResult = z.infer<typeof responseSchema>;
export type MomoIpn = z.infer<typeof ipnSchema>;
export function sandboxPayUrl(value: string) {
  try {
    const url = new URL(value);
    return url.origin === 'https://test-payment.momo.vn' &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function momoSignature(
  secret: string,
  fields: Record<string, string | number | boolean>,
) {
  return createHmac('sha256', secret)
    .update(
      Object.keys(fields)
        .sort()
        .map((key) => `${key}=${fields[key]}`)
        .join('&'),
    )
    .digest('hex');
}
export class MomoClient {
  constructor(
    readonly config: {
      partnerCode: string;
      accessKey: string;
      secretKey: string;
      ipnUrl: string;
      frontendUrl: string;
      timeoutMs: number;
    },
    private readonly send: typeof fetch = fetch,
  ) {}
  verifyIpn(body: MomoIpn) {
    const { signature, ...fields } = body;
    const expected = momoSignature(this.config.secretKey, {
      accessKey: this.config.accessKey,
      ...fields,
    });
    return (
      body.partnerCode === this.config.partnerCode &&
      timingSafeEqual(
        Buffer.from(signature, 'hex'),
        Buffer.from(expected, 'hex'),
      )
    );
  }
  private async post(
    path: string,
    body: Record<string, string | number | boolean>,
    signed: Record<string, string | number | boolean>,
  ): Promise<MomoResult> {
    const response = await this.send(
      `https://test-payment.momo.vn/v2/gateway/api/${path}`,
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.timeoutMs),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          signature: momoSignature(this.config.secretKey, {
            accessKey: this.config.accessKey,
            ...signed,
          }),
        }),
      },
    );
    // Never include provider bodies, URLs or secrets in errors/logs.
    if (!response.ok) throw new Error('MOMO_HTTP_ERROR');
    const data = responseSchema.parse(await response.json());
    if (
      data.partnerCode !== this.config.partnerCode ||
      data.orderId !== body.orderId ||
      data.requestId !== body.requestId
    )
      throw new Error('MOMO_RESPONSE_MISMATCH');
    return data;
  }
  create(payment: {
    id: string;
    booking_ref: string;
    amount_vnd: number;
    description: string;
  }) {
    const redirect = new URL('/payments/result', this.config.frontendUrl);
    redirect.searchParams.set('bookingRef', payment.booking_ref);
    const signed = {
      partnerCode: this.config.partnerCode,
      requestId: payment.id,
      orderId: payment.id,
      amount: payment.amount_vnd,
      orderInfo: payment.description,
      redirectUrl: redirect.href,
      ipnUrl: this.config.ipnUrl,
      requestType: 'captureWallet',
      extraData: '',
    };
    return this.post(
      'create',
      { ...signed, autoCapture: true, lang: 'vi' },
      signed,
    );
  }
  query(orderId: string, refund = false) {
    const signed = {
      partnerCode: this.config.partnerCode,
      requestId: randomUUID(),
      orderId,
    };
    return this.post(
      refund ? 'refund/query' : 'query',
      { ...signed, lang: 'vi' },
      signed,
    );
  }
  refund(
    refund: { id: string; amount_vnd: number; reason: string },
    transactionId: string,
  ) {
    const transId = Number(transactionId);
    if (!Number.isSafeInteger(transId) || transId <= 0)
      throw new Error('MOMO_UNSAFE_TRANSACTION_ID');
    const signed = {
      partnerCode: this.config.partnerCode,
      requestId: refund.id,
      orderId: refund.id,
      amount: refund.amount_vnd,
      transId,
      description: refund.reason,
    };
    return this.post('refund', { ...signed, lang: 'vi' }, signed);
  }
}
