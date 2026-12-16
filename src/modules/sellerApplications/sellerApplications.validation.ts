import { z } from 'zod';

export const createSellerApplicationSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(2, 'Business name must be at least 2 characters')
    .max(120),
  businessDescription: z
    .string()
    .trim()
    .min(10, 'Business description must be at least 10 characters')
    .max(1000),
  nidOrDocument: z
    .string()
    .trim()
    .min(4, 'Please provide a valid NID number or document URL')
    .max(500),
});

export const reviewSellerApplicationSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

export type CreateSellerApplicationInput = z.infer<typeof createSellerApplicationSchema>;
export type ReviewSellerApplicationInput = z.infer<typeof reviewSellerApplicationSchema>;
