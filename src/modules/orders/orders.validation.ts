import { z } from 'zod';

export const createOrderSchema = z.object({
  listingId: z.string().trim().min(1, 'Listing ID is required'),
  shippingAddress: z.object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    phone: z.string().trim().min(6, 'Valid phone number is required').max(30),
    street: z.string().trim().min(4, 'Street address is required').max(250),
    city: z.string().trim().min(2, 'City is required').max(80),
    postalCode: z.string().trim().max(20).optional().default(''),
  }),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
