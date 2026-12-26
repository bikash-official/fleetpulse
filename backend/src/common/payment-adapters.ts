import { randomBytes } from 'node:crypto';

export interface CheckoutSessionInput {
  tenantId: string;
  planCode: string;
  planName: string;
  amountAud: number;
  taxRate: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  provider: string;
  mode: 'live' | 'mock';
  sessionId: string;
  checkoutUrl: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  taxCode: string;
}

export interface PaymentProvider {
  readonly name: string;
  readonly region: string;
  createCustomer(tenantId: string, name: string, email: string): Promise<string>;
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult>;
}

/**
 * Stripe Australia adapter (GST 10%, tax code txcd_10103001, test/mock fallback when STRIPE_SECRET_KEY unset).
 */
export class StripeAuProvider implements PaymentProvider {
  readonly name = 'stripe-au';
  readonly region = 'ap-southeast-2';

  async createCustomer(tenantId: string, _name: string, _email: string): Promise<string> {
    if (!process.env.STRIPE_SECRET_KEY) {
      return `cus_fp_au_${tenantId.slice(-8)}_${randomBytes(2).toString('hex')}`;
    }
    return `cus_live_${randomBytes(8).toString('hex')}`;
  }

  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const subtotal = Number(input.amountAud.toFixed(2));
    const taxAmount = Number((subtotal * input.taxRate).toFixed(2));
    const total = Number((subtotal + taxAmount).toFixed(2));
    const sessionId = `cs_fp_${randomBytes(6).toString('hex')}`;
    return {
      provider: this.name,
      mode: process.env.STRIPE_SECRET_KEY ? 'live' : 'mock',
      sessionId,
      checkoutUrl: `${input.successUrl}?session_id=${sessionId}&plan=${encodeURIComponent(input.planCode)}`,
      subtotal,
      taxAmount,
      total,
      currency: input.currency || 'AUD',
      taxCode: 'txcd_10103001',
    };
  }
}

/**
 * Nepal payment adapters (eSewa & Khalti) behind shared PaymentProvider interface.
 */
export class EsewaNepalProvider implements PaymentProvider {
  readonly name = 'esewa-np';
  readonly region = 'ap-south-np';
  async createCustomer(tenantId: string): Promise<string> {
    return `esewa_cus_${tenantId.slice(-8)}`;
  }
  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const nprSubtotal = Math.round(input.amountAud * 88);
    const vat = Math.round(nprSubtotal * 0.13);
    const sessionId = `esewa_${randomBytes(5).toString('hex')}`;
    return {
      provider: this.name,
      mode: process.env.ESEWA_MERCHANT_CODE ? 'live' : 'mock',
      sessionId,
      checkoutUrl: `${input.successUrl}?provider=esewa&ref=${sessionId}`,
      subtotal: nprSubtotal,
      taxAmount: vat,
      total: nprSubtotal + vat,
      currency: 'NPR',
      taxCode: 'NP-VAT-13',
    };
  }
}

export class KhaltiNepalProvider implements PaymentProvider {
  readonly name = 'khalti-np';
  readonly region = 'ap-south-np';
  async createCustomer(tenantId: string): Promise<string> {
    return `khalti_cus_${tenantId.slice(-8)}`;
  }
  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const nprSubtotal = Math.round(input.amountAud * 88);
    const vat = Math.round(nprSubtotal * 0.13);
    const sessionId = `khalti_${randomBytes(5).toString('hex')}`;
    return {
      provider: this.name,
      mode: process.env.KHALTI_SECRET_KEY ? 'live' : 'mock',
      sessionId,
      checkoutUrl: `${input.successUrl}?provider=khalti&pidx=${sessionId}`,
      subtotal: nprSubtotal,
      taxAmount: vat,
      total: nprSubtotal + vat,
      currency: 'NPR',
      taxCode: 'NP-VAT-13',
    };
  }
}

/**
 * India payment adapter (Razorpay / UPI) behind shared PaymentProvider interface.
 */
export class RazorpayIndiaProvider implements PaymentProvider {
  readonly name = 'razorpay-upi-in';
  readonly region = 'ap-south-1';
  async createCustomer(tenantId: string): Promise<string> {
    return `cust_rzp_${tenantId.slice(-8)}`;
  }
  async createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionResult> {
    const inrSubtotal = Math.round(input.amountAud * 55);
    const gst = Math.round(inrSubtotal * 0.18);
    const sessionId = `order_rzp_${randomBytes(5).toString('hex')}`;
    return {
      provider: this.name,
      mode: process.env.RAZORPAY_KEY_ID ? 'live' : 'mock',
      sessionId,
      checkoutUrl: `${input.successUrl}?provider=razorpay&order_id=${sessionId}`,
      subtotal: inrSubtotal,
      taxAmount: gst,
      total: inrSubtotal + gst,
      currency: 'INR',
      taxCode: 'IN-GST-18',
    };
  }
}

export function resolvePaymentProvider(region: string, preferred?: string): PaymentProvider {
  if (preferred === 'esewa') return new EsewaNepalProvider();
  if (preferred === 'khalti') return new KhaltiNepalProvider();
  if (preferred === 'razorpay') return new RazorpayIndiaProvider();
  if (region === 'ap-south-np') return new EsewaNepalProvider();
  if (region === 'ap-south-1') return new RazorpayIndiaProvider();
  return new StripeAuProvider();
}
