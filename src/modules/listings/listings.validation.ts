import { z } from 'zod';

export const listingConditionEnum = z.enum(['new', 'like-new', 'used', 'refurbished']);

export const createListingSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z
    .string()
    .trim()
    .min(15, 'Description must be at least 15 characters')
    .max(3000),
  images: z
    .array(z.string().trim().url('Each image must be a valid URL'))
    .min(1, 'At least one product image is required')
    .max(8, 'Maximum 8 images allowed'),
  price: z.coerce.number().positive('Price must be greater than 0').max(100000000),
  categoryId: z.string().trim().min(1, 'Category is required'),
  condition: listingConditionEnum,
  location: z.string().trim().min(2, 'Location is required').max(100),
});

export const updateListingSchema = createListingSchema.partial();

export const reviewListingStatusSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

export const featureListingSchema = z.object({
  isFeatured: z.boolean(),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
