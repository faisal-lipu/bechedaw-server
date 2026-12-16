import { getCollections } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { buildUserIdFilter, toObjectId } from '../../utils/objectId.js';
import { escapeRegex } from '../../utils/regex.js';
import { createNotification } from '../notifications/notifications.service.js';
import type { UpdateProfileInput } from './users.validation.js';

function sanitizeUser(user: Record<string, unknown>) {
  return {
    id: (user.id as string) || String(user._id),
    name: user.name,
    email: user.email,
    profileImage: user.profileImage || '',
    phone: user.phone || '',
    address: user.address || '',
    role: user.role,
    sellerStatus: user.sellerStatus ?? null,
    businessName: user.businessName || '',
    businessDescription: user.businessDescription || '',
    isBanned: Boolean(user.isBanned),
    wishlist: Array.isArray(user.wishlist) ? user.wishlist : [],
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function updateMyProfile(userId: string, role: string, input: UpdateProfileInput) {
  const { users } = getCollections();

  const updateFields: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updateFields.name = input.name;
  if (input.profileImage !== undefined) updateFields.profileImage = input.profileImage;
  if (input.phone !== undefined) updateFields.phone = input.phone;
  if (input.address !== undefined) updateFields.address = input.address;

  if (role === 'seller') {
    if (input.businessName !== undefined) updateFields.businessName = input.businessName;
    if (input.businessDescription !== undefined) {
      updateFields.businessDescription = input.businessDescription;
    }
  }

  const updated = await users.findOneAndUpdate(
    buildUserIdFilter(userId),
    { $set: updateFields },
    { returnDocument: 'after', projection: { password: 0 } },
  );

  if (!updated) {
    throw new AppError(404, 'User not found.');
  }

  return sanitizeUser(updated as unknown as Record<string, unknown>);
}

export async function getMyWishlist(userId: string) {
  const { users, listings } = getCollections();
  const userDoc = await users.findOne(buildUserIdFilter(userId));
  if (!userDoc) {
    throw new AppError(404, 'User not found.');
  }

  const wishlistIds = (userDoc.wishlist || [])
    .map((id) => toObjectId(String(id)))
    .filter((oid): oid is NonNullable<typeof oid> => oid !== null);

  if (wishlistIds.length === 0) {
    return [];
  }

  return listings
    .aggregate([
      {
        $match: {
          _id: { $in: wishlistIds },
          isDeleted: { $ne: true },
        },
      },
      {
        $lookup: {
          from: 'categories',
          localField: 'categoryId',
          foreignField: '_id',
          as: 'category',
        },
      },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $sort: { createdAt: -1 } },
    ])
    .toArray();
}

export async function toggleWishlistItem(userId: string, listingId: string) {
  const listingOid = toObjectId(listingId);
  if (!listingOid) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { users, listings } = getCollections();
  const listing = await listings.findOne({
    _id: listingOid,
    status: { $in: ['approved', 'active'] },
    isDeleted: { $ne: true },
  });
  if (!listing) {
    throw new AppError(404, 'Listing not found or unavailable.');
  }

  const userDoc = await users.findOne(buildUserIdFilter(userId));
  if (!userDoc) {
    throw new AppError(404, 'User not found.');
  }

  const currentWishlist = Array.isArray(userDoc.wishlist) ? userDoc.wishlist : [];
  const exists = currentWishlist.includes(listingId);

  const updated = await users.findOneAndUpdate(
    buildUserIdFilter(userId),
    exists
      ? { $pull: { wishlist: listingId }, $set: { updatedAt: new Date() } }
      : { $addToSet: { wishlist: listingId }, $set: { updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  return {
    added: !exists,
    wishlist: updated?.wishlist ?? [],
  };
}

export async function adminListUsers(query: {
  search?: string;
  role?: string;
  page?: number;
  limit?: number;
}) {
  const { users } = getCollections();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {};
  if (query.role && ['admin', 'user', 'seller'].includes(query.role)) {
    filter.role = query.role;
  } else {
    filter.role = 'user';
  }

  if (query.search?.trim()) {
    const safeRegex = { $regex: escapeRegex(query.search.trim()), $options: 'i' };
    filter.$or = [{ name: safeRegex }, { email: safeRegex }];
  }

  const [items, total] = await Promise.all([
    users
      .find(filter, { projection: { password: 0 } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    users.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => sanitizeUser(doc as unknown as Record<string, unknown>)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function adminGetUserDetails(targetUserId: string) {
  const { users, orders } = getCollections();
  const userDoc = await users.findOne(buildUserIdFilter(targetUserId), {
    projection: { password: 0 },
  });
  if (!userDoc) {
    throw new AppError(404, 'User not found.');
  }

  const normalizedId = userDoc.id || String(userDoc._id);
  const userOrders = await orders
    .find({ $or: [{ buyerId: normalizedId }, { sellerId: normalizedId }] })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();

  return {
    user: sanitizeUser(userDoc as unknown as Record<string, unknown>),
    orders: userOrders,
  };
}

export async function adminSetUserBan(
  adminId: string,
  targetUserId: string,
  isBanned: boolean,
) {
  if (adminId === targetUserId) {
    throw new AppError(400, 'Admins cannot ban their own account.');
  }

  const { users } = getCollections();
  const updated = await users.findOneAndUpdate(
    buildUserIdFilter(targetUserId),
    { $set: { isBanned, updatedAt: new Date() } },
    { returnDocument: 'after', projection: { password: 0 } },
  );

  if (!updated) {
    throw new AppError(404, 'User not found.');
  }

  return sanitizeUser(updated as unknown as Record<string, unknown>);
}

export async function adminPromoteToSeller(targetUserId: string) {
  const { users } = getCollections();
  const existing = await users.findOne(buildUserIdFilter(targetUserId));
  if (!existing) {
    throw new AppError(404, 'User not found.');
  }

  if (existing.role === 'admin') {
    throw new AppError(400, 'Cannot change an admin account to seller.');
  }

  const updated = await users.findOneAndUpdate(
    buildUserIdFilter(targetUserId),
    {
      $set: {
        role: 'seller',
        sellerStatus: 'approved',
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after', projection: { password: 0 } },
  );

  const normalizedId = existing.id || String(existing._id);
  await createNotification({
    userId: normalizedId,
    title: 'Promoted to Verified Seller',
    message: 'An administrator promoted your account to Verified Seller. You can now list products!',
    type: 'seller',
    link: '/dashboard/seller',
  });

  return sanitizeUser(updated as unknown as Record<string, unknown>);
}

export async function adminListSellers(query: {
  sellerStatus?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  const { users } = getCollections();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { role: 'seller' };
  if (query.sellerStatus && ['pending', 'approved', 'rejected'].includes(query.sellerStatus)) {
    filter.sellerStatus = query.sellerStatus;
  }

  if (query.search?.trim()) {
    const safeRegex = { $regex: escapeRegex(query.search.trim()), $options: 'i' };
    filter.$or = [{ name: safeRegex }, { email: safeRegex }, { businessName: safeRegex }];
  }

  const [items, total] = await Promise.all([
    users
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $addFields: {
            resolvedUserId: { $ifNull: ['$id', { $toString: '$_id' }] },
          },
        },
        {
          $lookup: {
            from: 'listings',
            localField: 'resolvedUserId',
            foreignField: 'sellerId',
            as: 'sellerListings',
          },
        },
        {
          $lookup: {
            from: 'orders',
            localField: 'resolvedUserId',
            foreignField: 'sellerId',
            as: 'sellerOrders',
          },
        },
        {
          $project: {
            password: 0,
            resolvedUserId: 0,
          },
        },
      ])
      .toArray(),
    users.countDocuments(filter),
  ]);

  const enriched = items.map((doc) => {
    const record = doc as Record<string, unknown>;
    const sellerListings = Array.isArray(record.sellerListings) ? record.sellerListings : [];
    const sellerOrders = Array.isArray(record.sellerOrders) ? record.sellerOrders : [];
    const totalSales = sellerOrders
      .filter((order) => (order as { paymentStatus?: string }).paymentStatus === 'paid')
      .reduce((sum, order) => sum + Number((order as { amount?: number }).amount || 0), 0);

    return {
      ...sanitizeUser(record),
      listingsCount: sellerListings.length,
      ordersCount: sellerOrders.length,
      totalSales,
    };
  });

  return {
    items: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function adminUpdateSellerStatus(
  targetSellerId: string,
  payload: { sellerStatus?: 'approved' | 'rejected' | 'pending'; isBanned?: boolean },
) {
  const { users } = getCollections();
  const existing = await users.findOne(buildUserIdFilter(targetSellerId));
  if (!existing || existing.role !== 'seller') {
    throw new AppError(404, 'Seller account not found.');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (payload.sellerStatus !== undefined) updates.sellerStatus = payload.sellerStatus;
  if (payload.isBanned !== undefined) updates.isBanned = payload.isBanned;

  const updated = await users.findOneAndUpdate(
    buildUserIdFilter(targetSellerId),
    { $set: updates },
    { returnDocument: 'after', projection: { password: 0 } },
  );

  const normalizedId = existing.id || String(existing._id);
  if (payload.sellerStatus === 'approved' || payload.sellerStatus === 'rejected') {
    await createNotification({
      userId: normalizedId,
      title:
        payload.sellerStatus === 'approved'
          ? 'Seller Account Approved'
          : 'Seller Account Rejected',
      message:
        payload.sellerStatus === 'approved'
          ? 'Your seller account has been approved! You can now create listings.'
          : 'Your seller verification request was rejected. Please contact support for details.',
      type: 'seller',
      link: '/dashboard/seller',
    });
  }

  return sanitizeUser(updated as unknown as Record<string, unknown>);
}
