import { z } from 'zod';

export const initPaymentSchema = z.object({
  orderId: z.string().trim().min(1, 'Order ID is required'),
});

export type InitPaymentInput = z.infer<typeof initPaymentSchema>;
