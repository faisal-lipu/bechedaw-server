import { getCollections } from '../../config/db.js';
import type { AuthenticatedUser, ListingCondition } from '../../types/domain.js';
import { AppError } from '../../utils/appError.js';
import { toObjectId } from '../../utils/objectId.js';
import { escapeRegex } from '../../utils/regex.js';
import { createNotification } from '../notifications/notifications.service.js';
import type { CreateListingInput, UpdateListingInput } from './listings.validation.js';

export interface ListingSearchQuery {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string;
  location?: string;
  featured?: string;
  sort?: string;
  status?: string;
  sellerId?: string;
  page?: number;
  limit?: number;
}

const VALID_CONDITIONS = new Set<ListingCondition>(['new', 'like-new', 'used', 'refurbished']);

function buildSortStage(sort?: string): Record<string, 1 | -1> {
  switch (sort) {
    case 'price_asc':
      return { price: 1, createdAt: -1 };
    case 'price_desc':
      return { price: -1, createdAt: -1 };
    case 'popular':
      return { views: -1, createdAt: -1 };
    case 'newest':
    default:
      return { createdAt: -1 };
  }
}

const LISTING_ENRICHMENT_STAGES = [
  {
    $lookup: {
      from: 'categories',
      localField: 'categoryId',
      foreignField: '_id',
      as: 'categoryDoc',
    },
  },
  { $unwind: { path: '$categoryDoc', preserveNullAndEmptyArrays: true } },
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
        {
          $project: {
            _id: 1,
            id: 1,
            name: 1,
            profileImage: 1,
            businessName: 1,
            sellerStatus: 1,
          },
        },
      ],
      as: 'sellerDoc',
    },
  },
  { $unwind: { path: '$sellerDoc', preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: 'reviews',
      let: { sid: '$sellerId' },
      pipeline: [
        { $match: { $expr: { $eq: ['$sellerId', '$$sid'] } } },
        {
          $group: {
            _id: '$sellerId',
            avgRating: { $avg: '$rating' },
            reviewCount: { $sum: 1 },
          },
        },
      ],
      as: 'sellerRatingStats',
    },
  },
  {
    $addFields: {
      category: {
        _id: '$categoryDoc._id',
        name: '$categoryDoc.name',
        image: '$categoryDoc.image',
      },
      seller: {
        id: { $ifNull: ['$sellerDoc.id', { $toString: '$sellerDoc._id' }] },
        name: '$sellerDoc.name',
        profileImage: '$sellerDoc.profileImage',
        businessName: '$sellerDoc.businessName',
        sellerStatus: '$sellerDoc.sellerStatus',
        rating: {
          $round: [{ $ifNull: [{ $arrayElemAt: ['$sellerRatingStats.avgRating', 0] }, 0] }, 1],
        },
        reviewCount: {
          $ifNull: [{ $arrayElemAt: ['$sellerRatingStats.reviewCount', 0] }, 0],
        },
      },
    },
  },
  {
    $project: {
      categoryDoc: 0,
      sellerDoc: 0,
      sellerRatingStats: 0,
    },
  },
];

function buildMarketplaceFilter(query: ListingSearchQuery, publicOnly: boolean) {
  const filter: Record<string, unknown> = {
    isDeleted: { $ne: true },
  };

  if (publicOnly) {
    filter.status = { $in: ['approved', 'active'] };
  } else if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.sellerId) {
    filter.sellerId = query.sellerId;
  }

  if (query.search?.trim()) {
    const regex = { $regex: escapeRegex(query.search.trim()), $options: 'i' };
    filter.$or = [{ title: regex }, { description: regex }];
  }

  if (query.category?.trim()) {
    const catOid = toObjectId(query.category.trim());
    if (catOid) {
      filter.categoryId = catOid;
    } else {
      // Impossible match when invalid category ID is supplied
      filter.categoryId = null;
    }
  }

  const priceFilter: Record<string, number> = {};
  if (query.minPrice !== undefined && !Number.isNaN(Number(query.minPrice))) {
    priceFilter.$gte = Number(query.minPrice);
  }
  if (query.maxPrice !== undefined && !Number.isNaN(Number(query.maxPrice))) {
    priceFilter.$lte = Number(query.maxPrice);
  }
  if (Object.keys(priceFilter).length > 0) {
    filter.price = priceFilter;
  }

  if (query.condition?.trim()) {
    const parts = query.condition
      .split(',')
      .map((item) => item.trim())
      .filter((item): item is ListingCondition => VALID_CONDITIONS.has(item as ListingCondition));
    if (parts.length === 1) {
      filter.condition = parts[0];
    } else if (parts.length > 1) {
      filter.condition = { $in: parts };
    }
  }

  if (query.location?.trim()) {
    filter.location = { $regex: escapeRegex(query.location.trim()), $options: 'i' };
  }

  if (query.featured === 'true') {
    filter.isFeatured = true;
  }

  return filter;
}

/**
 * Searches, filters, sorts, and paginates listings entirely via MongoDB queries and aggregation.
 */
export async function queryListings(query: ListingSearchQuery, publicOnly: boolean) {
  const { listings } = getCollections();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 9));
  const skip = (page - 1) * limit;

  const filter = buildMarketplaceFilter(query, publicOnly);
  const sortStage = buildSortStage(query.sort);

  const [items, total] = await Promise.all([
    listings
      .aggregate([
        { $match: filter },
        { $sort: sortStage },
        { $skip: skip },
        { $limit: limit },
        ...LISTING_ENRICHMENT_STAGES,
      ])
      .toArray(),
    listings.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getListingDetails(id: string, requester?: AuthenticatedUser) {
  const objectId = toObjectId(id);
  if (!objectId) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings } = getCollections();
  const results = await listings
    .aggregate([
      { $match: { _id: objectId, isDeleted: { $ne: true } } },
      ...LISTING_ENRICHMENT_STAGES,
    ])
    .toArray();

  const listing = results[0];
  if (!listing) {
    throw new AppError(404, 'Listing not found.');
  }

  const isPublicStatus = ['approved', 'active', 'sold'].includes(String(listing.status));
  const isOwnerOrAdmin =
    requester && (requester.role === 'admin' || requester.id === listing.sellerId);

  if (!isPublicStatus && !isOwnerOrAdmin) {
    throw new AppError(404, 'Listing is not publicly available.');
  }

  if (!isOwnerOrAdmin) {
    await listings.updateOne({ _id: objectId }, { $inc: { views: 1 } });
    listing.views = Number(listing.views || 0) + 1;
  }

  return listing;
}

export async function createListing(sellerId: string, input: CreateListingInput) {
  const categoryOid = toObjectId(input.categoryId);
  if (!categoryOid) {
    throw new AppError(400, 'Invalid category ID.');
  }

  const { categories, listings } = getCollections();
  const category = await categories.findOne({ _id: categoryOid, isActive: true });
  if (!category) {
    throw new AppError(400, 'Selected category does not exist or is inactive.');
  }

  const now = new Date();
  const doc = {
    title: input.title,
    description: input.description,
    images: input.images,
    price: input.price,
    categoryId: categoryOid,
    condition: input.condition,
    location: input.location,
    sellerId,
    status: 'pending' as const,
    isFeatured: false,
    views: 0,
    createdAt: now,
    updatedAt: now,
  };

  const result = await listings.insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function updateSellerListing(
  listingId: string,
  sellerId: string,
  input: UpdateListingInput,
) {
  const objectId = toObjectId(listingId);
  if (!objectId) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings, categories, orders, users } = getCollections();
  const existing = await listings.findOne({ _id: objectId, isDeleted: { $ne: true } });
  if (!existing) {
    throw new AppError(404, 'Listing not found.');
  }

  if (existing.sellerId !== sellerId) {
    throw new AppError(403, 'You can only edit your own listings.');
  }

  if (existing.status === 'sold') {
    throw new AppError(400, 'Sold listings cannot be edited.');
  }

  const activeOrdersCount = await orders.countDocuments({
    listingId: objectId,
    status: { $in: ['confirmed', 'shipped'] },
  });

  if (activeOrdersCount > 0 && (input.price !== undefined || input.categoryId !== undefined)) {
    throw new AppError(
      400,
      'Cannot modify price or category while there are active confirmed/shipped orders on this listing.',
    );
  }

  const updateFields: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (input.title !== undefined) updateFields.title = input.title;
  if (input.description !== undefined) updateFields.description = input.description;
  if (input.images !== undefined) updateFields.images = input.images;
  if (input.price !== undefined) updateFields.price = input.price;
  if (input.condition !== undefined) updateFields.condition = input.condition;
  if (input.location !== undefined) updateFields.location = input.location;

  if (input.categoryId !== undefined) {
    const catOid = toObjectId(input.categoryId);
    if (!catOid) {
      throw new AppError(400, 'Invalid category ID.');
    }
    const category = await categories.findOne({ _id: catOid, isActive: true });
    if (!category) {
      throw new AppError(400, 'Selected category does not exist or is inactive.');
    }
    updateFields.categoryId = catOid;
  }

  const updated = await listings.findOneAndUpdate(
    { _id: objectId },
    { $set: updateFields },
    { returnDocument: 'after' },
  );

  // Optional distinction feature: notify wishlisted buyers when price drops on an approved listing
  if (
    input.price !== undefined &&
    input.price < existing.price &&
    ['approved', 'active'].includes(existing.status)
  ) {
    const wishlistedUsers = await users
      .find({ wishlist: listingId }, { projection: { _id: 1, id: 1 } })
      .toArray();

    await Promise.all(
      wishlistedUsers.map((u) =>
        createNotification({
          userId: u.id || String(u._id),
          title: 'Price Drop Alert!',
          message: `"${existing.title}" dropped from ${existing.price} BDT to ${input.price} BDT.`,
          type: 'price_drop',
          link: `/listings/${listingId}`,
        }),
      ),
    );
  }

  return updated;
}

export async function deleteListing(listingId: string, requester: AuthenticatedUser) {
  const objectId = toObjectId(listingId);
  if (!objectId) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings, orders, users } = getCollections();
  const existing = await listings.findOne({ _id: objectId, isDeleted: { $ne: true } });
  if (!existing) {
    throw new AppError(404, 'Listing not found.');
  }

  if (requester.role !== 'admin' && existing.sellerId !== requester.id) {
    throw new AppError(403, 'You do not have permission to delete this listing.');
  }

  const existingOrdersCount = await orders.countDocuments({ listingId: objectId });
  if (existingOrdersCount > 0) {
    // Preserve listing record for historical order integrity while hiding from marketplace/seller lists
    await listings.updateOne(
      { _id: objectId },
      { $set: { isDeleted: true, isFeatured: false, updatedAt: new Date() } },
    );
  } else {
    await listings.deleteOne({ _id: objectId });
  }

  await users.updateMany({ wishlist: listingId }, { $pull: { wishlist: listingId } });
}

export async function adminReviewListing(listingId: string, status: 'approved' | 'rejected') {
  const objectId = toObjectId(listingId);
  if (!objectId) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings } = getCollections();
  const updated = await listings.findOneAndUpdate(
    { _id: objectId, isDeleted: { $ne: true } },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new AppError(404, 'Listing not found.');
  }

  await createNotification({
    userId: updated.sellerId,
    title: status === 'approved' ? 'Listing Approved' : 'Listing Rejected',
    message:
      status === 'approved'
        ? `Your listing "${updated.title}" has been approved and is now live on Bechedaw.com.`
        : `Your listing "${updated.title}" was rejected by moderation. Please review and update it.`,
    type: 'listing',
    link: '/dashboard/seller/listings',
  });

  return updated;
}

export async function setListingFeatured(
  listingId: string,
  requester: AuthenticatedUser,
  isFeatured: boolean,
) {
  const objectId = toObjectId(listingId);
  if (!objectId) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings } = getCollections();
  const existing = await listings.findOne({ _id: objectId, isDeleted: { $ne: true } });
  if (!existing) {
    throw new AppError(404, 'Listing not found.');
  }

  if (requester.role !== 'admin') {
    if (requester.role !== 'seller' || requester.sellerStatus !== 'approved') {
      throw new AppError(403, 'Only approved sellers or admins can promote listings.');
    }
    if (existing.sellerId !== requester.id) {
      throw new AppError(403, 'You do not have permission to feature this listing.');
    }
  }

  if (isFeatured && !['approved', 'active'].includes(existing.status)) {
    throw new AppError(400, 'Only approved listings can be featured.');
  }

  return listings.findOneAndUpdate(
    { _id: objectId },
    { $set: { isFeatured, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
}
