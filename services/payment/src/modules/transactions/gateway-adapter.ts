import type { RefundReason } from '@skycinema/contracts';

export interface GatewayChargeRequest {
  paymentId: string;
  bookingRef: string;
  amountVnd: number;
  currency: 'VND';
  description: string;
}

export interface GatewayChargeResult {
  externalRef: string;
  status: 'pending' | 'succeeded' | 'failed';
}

export interface GatewayRefundRequest {
  paymentId: string;
  refundId: string;
  amountVnd: number;
  reason: RefundReason;
}

export interface GatewayRefundResult {
  status: 'succeeded' | 'failed';
  failureCode?: string;
}

/**
 * Pluggable payment gateway contract allowing VNPay, MoMo, or Stripe adapters
 * to replace the local simulator without modifying transaction/refund logic.
 */
export interface PaymentGatewayAdapter {
  createCharge(input: GatewayChargeRequest): Promise<GatewayChargeResult>;
  verifyWebhook(input: {
    rawBody: string;
    headers: Record<string, string | undefined>;
  }): Promise<boolean>;
  refundCharge(input: GatewayRefundRequest): Promise<GatewayRefundResult>;
}

export class SimulatorGatewayAdapter implements PaymentGatewayAdapter {
  async createCharge(
    input: GatewayChargeRequest,
  ): Promise<GatewayChargeResult> {
    return {
      externalRef: `sim_${input.paymentId}`,
      status: 'pending',
    };
  }

  async verifyWebhook(): Promise<boolean> {
    return true;
  }

  async refundCharge(
    _input: GatewayRefundRequest,
  ): Promise<GatewayRefundResult> {
    return { status: 'succeeded' };
  }
}
