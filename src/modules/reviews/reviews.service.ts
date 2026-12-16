import { getCollections } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { toObjectId } from '../../utils/objectId.js';
import { createNotification } from '../notifications/notifications.service.js';
import type { CreateReviewInput } from './reviews.validation.js';

const REVIEW_LOOKUP_STAGES = [
  {
    $lookup: {
      from: 'users',
      let: { rid: '$reviewerId' },
      pipeline: [
        {
          $match: {
            $expr: {
              $or: [{ $eq: ['$id', '$$rid'] }, { $eq: [{ $toString: '$_id' }, '$$rid'] }],
            },
          },
        },
        { $project: { _id: 1, id: 1, name: 1, profileImage: 1 } },
      ],
      as: 'reviewer',
    },
  },
  { $unwind: { path: '$reviewer', preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: 'users',
      let: { sid: '$sellerId' },
      pipeline: [
        {
          $match: {
            $expr: {
              $or: [{ $eq: ['$id', '$$sid'] }, { $eq: [{ $toString: '$_id' }, '$$sid'] }],
            },
          },
        },
        { $project: { _id: 1, id: 1, name: 1, businessName: 1 } },
      ],
      as: 'seller',
    },
  },
  { $unwind: { path: '$seller', preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: 'listings',
      localField: 'listingId',
      foreignField: '_id',
      as: 'listing',
    },
  },
  { $unwind: { path: '$listing', preserveNullAndEmptyArrays: true } },
  {
    $project: {
      _id: 1,
      orderId: 1,
      reviewerId: 1,
      sellerId: 1,
      listingId: 1,
      rating: 1,
      comment: 1,
      createdAt: 1,
      reviewer: 1,
      seller: 1,
      listing: {
        _id: '$listing._id',
        title: '$listing.title',
        images: '$listing.images',
        price: '$listing.price',
      },
    },
  },
];

export async function createReview(reviewerId: string, input: CreateReviewInput) {
  const orderOid = toObjectId(input.orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders, reviews } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (order.buyerId !== reviewerId) {
    throw new AppError(403, 'You can only review orders that you placed.');
  }

  if (order.paymentStatus !== 'paid' || order.status !== 'delivered') {
    throw new AppError(400, 'Reviews can only be submitted for paid and delivered orders.');
  }

  const existing = await reviews.findOne({ orderId: orderOid });
  if (existing) {
    throw new AppError(409, 'You have already submitted a review for this order.');
  }

  const doc = {
    orderId: orderOid,
    reviewerId,
    sellerId: order.sellerId,
    listingId: order.listingId,
    rating: input.rating,
    comment: input.comment,
    createdAt: new Date(),
  };

  const result = await reviews.insertOne(doc);

  await createNotification({
    userId: order.sellerId,
    title: 'New Buyer Review',
    message: `A buyer left a ${input.rating}-star review on your listing.`,
    type: 'order',
    link: '/dashboard/seller/sales',
  });

  return { _id: result.insertedId, ...doc };
}

export async function getMyReviews(reviewerId: string) {
  const { reviews, orders } = getCollections();

  const [submittedReviews, deliveredOrders] = await Promise.all([
    reviews
      .aggregate([
        { $match: { reviewerId } },
        { $sort: { createdAt: -1 } },
        ...REVIEW_LOOKUP_STAGES,
      ])
      .toArray(),
    orders
      .aggregate([
        {
          $match: {
            buyerId: reviewerId,
            status: 'delivered',
            paymentStatus: 'paid',
          },
        },
        {
          $lookup: {
            from: 'reviews',
            localField: '_id',
            foreignField: 'orderId',
            as: 'existingReview',
          },
        },
        { $match: { existingReview: { $size: 0 } } },
        {
          $project: {
            _id: 1,
            listingId: 1,
            amount: 1,
            createdAt: 1,
            listingSnapshot: 1,
          },
        },
        { $sort: { createdAt: -1 } },
      ])
      .toArray(),
  ]);

  return {
    submittedReviews,
    pendingReviewOrders: deliveredOrders,
  };
}

export async function getReviewsForSeller(sellerId: string) {
  const { reviews } = getCollections();
  return reviews
    .aggregate([
      { $match: { sellerId } },
      { $sort: { createdAt: -1 } },
      ...REVIEW_LOOKUP_STAGES,
    ])
    .toArray();
}

export async function getReviewsForListing(listingId: string) {
  const listingOid = toObjectId(listingId);
  if (!listingOid) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { reviews } = getCollections();
  return reviews
    .aggregate([
      { $match: { listingId: listingOid } },
      { $sort: { createdAt: -1 } },
      ...REVIEW_LOOKUP_STAGES,
    ])
    .toArray();
}

export async function getPublicTestimonials(limit = 6) {
  const { reviews } = getCollections();
  return reviews
    .aggregate([
      { $match: { rating: { $gte: 4 } } },
      { $sort: { createdAt: -1 } },
      { $limit: limit },
      ...REVIEW_LOOKUP_STAGES,
    ])
    .toArray();
}

export async function adminListReviews(page = 1, limit = 20) {
  const { reviews } = getCollections();
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    reviews
      .aggregate([
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: safeLimit },
        ...REVIEW_LOOKUP_STAGES,
      ])
      .toArray(),
    reviews.countDocuments({}),
  ]);

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function adminDeleteReview(reviewId: string) {
  const reviewOid = toObjectId(reviewId);
  if (!reviewOid) {
    throw new AppError(400, 'Invalid review ID.');
  }

  const { reviews } = getCollections();
  const result = await reviews.deleteOne({ _id: reviewOid });
  if (result.deletedCount === 0) {
    throw new AppError(404, 'Review not found.');
  }
}
