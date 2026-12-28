import {
  serviceRequestHeaders,
  paymentRequestScope,
} from '@skycinema/service-kit';
import {
  paymentRefundResponseSchema,
  paymentTransactionResponseSchema,
  type PaymentRefundRequest,
  type PaymentRefundResponse,
  paymentCompletionResponseSchema,
  type PaymentTransactionRequest,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';

export interface CreatePaymentTransactionResult {
  fresh: boolean;
  response: PaymentTransactionResponse;
}

export interface PaymentServiceClient {
  simulateTransaction?(
    id: string,
    status: 'succeeded' | 'failed',
  ): Promise<void>;
  createTransaction(
    input: PaymentTransactionRequest,
  ): Promise<CreatePaymentTransactionResult>;
  getTransaction(
    paymentTransactionId: string,
  ): Promise<PaymentTransactionResponse | null>;
  refundTransaction(
    paymentTransactionId: string,
    input: PaymentRefundRequest,
    idempotencyKey: string,
  ): Promise<PaymentRefundResponse>;
}

export class HttpPaymentServiceClient implements PaymentServiceClient {
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: {
    baseUrl?: string;
    secret?: string;
    timeoutMs?: number;
    maxRetries?: number;
    fetchFn?: typeof fetch;
  }) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.secret = options.secret ?? '';
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxRetries = options.maxRetries ?? 2;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async fetchWithRetry(
    url: string,
    init: RequestInit,
    requestId?: string,
  ): Promise<Response> {
    const headers = {
      ...(init.headers as Record<string, string>),
      ...(requestId ? { 'X-Request-Id': requestId } : {}),
    };
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        const res = await this.fetchFn(url, {
          ...init,
          headers: {
            ...headers,
            ...(await serviceRequestHeaders(
              'payment',
              paymentRequestScope(init.method ?? 'GET', new URL(url).pathname),
            )),
          },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (
          res.status >= 500 &&
          res.status !== 503 &&
          attempt < this.maxRetries
        ) {
          const jitter = Math.floor(Math.random() * 50);
          await new Promise((r) => setTimeout(r, 80 * 2 ** attempt + jitter));
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt < this.maxRetries) {
          const jitter = Math.floor(Math.random() * 50);
          await new Promise((r) => setTimeout(r, 80 * 2 ** attempt + jitter));
          continue;
        }
      }
    }
    throw lastError;
  }

  private assertConfigured(): void {
    if (!this.baseUrl || this.secret.length < 32) {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình kết nối nội bộ.',
      );
    }
  }

  async createTransaction(
    input: PaymentTransactionRequest,
    requestId?: string,
  ): Promise<CreatePaymentTransactionResult> {
    this.assertConfigured();

    let response: Response;
    try {
      response = await this.fetchWithRetry(
        `${this.baseUrl}/api/v1/payments/transactions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Service-Secret': this.secret,
            ...(await serviceRequestHeaders('payment', 'payments:simulate')),
          },
          body: JSON.stringify(input),
        },
        requestId,
      );
    } catch {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán. Vui lòng thử lại.',
      );
    }

    if (response.status === 503) {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa sẵn sàng cấu hình nội bộ.',
      );
    }

    if (!response.ok) {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Dịch vụ thanh toán không thể khởi tạo giao dịch lúc này.',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Phản hồi từ dịch vụ thanh toán không hợp lệ.',
      );
    }

    const parsed = paymentTransactionResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Dữ liệu giao dịch từ dịch vụ thanh toán không khớp hợp đồng.',
      );
    }

    return {
      fresh: response.status === 201,
      response: parsed.data,
    };
  }

  async simulateTransaction(id: string, status: 'succeeded' | 'failed') {
    this.assertConfigured();
    try {
      const response = await this.fetchFn(
        this.baseUrl +
          '/api/v1/payments/transactions/' +
          encodeURIComponent(id) +
          '/simulate',
        {
          method: 'POST',
          redirect: 'error',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Secret': this.secret,
            ...(await serviceRequestHeaders('payment', 'payments:simulate')),
          },
          body: JSON.stringify({ status }),
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
      if (response.status === 409)
        throw new BookingsError(
          409,
          'BOOKING_NOT_PAYABLE',
          'Giao dịch đã kết thúc.',
        );
      if (response.ok) {
        const result = paymentCompletionResponseSchema.safeParse(
          await response.json(),
        );
        if (
          result.success &&
          result.data.data.paymentTransactionId === id &&
          result.data.data.status === status
        )
          return;
      }
    } catch (error) {
      if (error instanceof BookingsError) throw error;
    }
    throw new BookingsError(
      502,
      'PAYMENT_SERVICE_ERROR',
      'Chưa nhận được kết quả từ Payment. Hãy kiểm tra lại trạng thái đơn.',
    );
  }
  async getTransaction(
    paymentTransactionId: string,
    requestId?: string,
  ): Promise<PaymentTransactionResponse | null> {
    this.assertConfigured();

    let response: Response;
    try {
      response = await this.fetchWithRetry(
        `${this.baseUrl}/api/v1/payments/transactions/${encodeURIComponent(paymentTransactionId)}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'X-Service-Secret': this.secret,
          },
        },
        requestId,
      );
    } catch {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán để đọc trạng thái giao dịch.',
      );
    }

    if (response.status === 404) {
      return null;
    }

    if (response.status === 503) {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa sẵn sàng cấu hình nội bộ.',
      );
    }

    if (!response.ok) {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể đọc trạng thái giao dịch từ dịch vụ thanh toán.',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Phản hồi trạng thái giao dịch không hợp lệ.',
      );
    }

    const parsed = paymentTransactionResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Dữ liệu trạng thái giao dịch không khớp hợp đồng.',
      );
    }

    return parsed.data;
  }

  async refundTransaction(
    paymentTransactionId: string,
    input: PaymentRefundRequest,
    idempotencyKey: string,
    requestId?: string,
  ): Promise<PaymentRefundResponse> {
    this.assertConfigured();

    let response: Response;
    try {
      response = await this.fetchWithRetry(
        `${this.baseUrl}/api/v1/payments/transactions/${encodeURIComponent(paymentTransactionId)}/refund`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Service-Secret': this.secret,
            'Idempotency-Key': idempotencyKey,
            'X-Caller-Service': 'core',
          },
          body: JSON.stringify(input),
        },
        requestId,
      );
    } catch {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán để hoàn tiền.',
      );
    }

    if (!response.ok) {
      throw new BookingsError(
        response.status === 409 || response.status === 404
          ? response.status
          : 502,
        response.status === 409 ? 'REFUND_CONFLICT' : 'PAYMENT_SERVICE_ERROR',
        'Dịch vụ thanh toán từ chối yêu cầu hoàn tiền.',
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = paymentRefundResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Dữ liệu hoàn tiền từ dịch vụ thanh toán không khớp hợp đồng.',
      );
    }
    return parsed.data;
  }
}
