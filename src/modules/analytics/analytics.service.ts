import { getCollections } from '../../config/db.js';
import { buildUserIdFilter } from '../../utils/objectId.js';

export async function getUserDashboardAnalytics(userId: string) {
  const { orders, reviews, users } = getCollections();

  const [orderSummary, recentOrders, recentReviews, monthlySpend, userDoc] = await Promise.all([
    orders
      .aggregate([
        { $match: { buyerId: userId } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalSpent: {
              $sum: {
                $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0],
              },
            },
            deliveredOrders: {
              $sum: {
                $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0],
              },
            },
          },
        },
        { $project: { _id: 0, totalOrders: 1, totalSpent: 1, deliveredOrders: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { buyerId: userId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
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
            amount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
            listingId: '$listing._id',
            listingTitle: { $ifNull: ['$listing.title', '$listingSnapshot.title'] },
            listingImage: {
              $ifNull: [{ $arrayElemAt: ['$listing.images', 0] }, '$listingSnapshot.image'],
            },
          },
        },
      ])
      .toArray(),
    reviews
      .aggregate([
        { $match: { reviewerId: userId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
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
            rating: 1,
            comment: 1,
            createdAt: 1,
            listingId: '$listing._id',
            listingTitle: '$listing.title',
            listingImage: { $arrayElemAt: ['$listing.images', 0] },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { buyerId: userId, paymentStatus: 'paid' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            amount: { $sum: '$amount' },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', amount: 1, orders: 1 } },
      ])
      .toArray(),
    users.findOne(buildUserIdFilter(userId), { projection: { wishlist: 1 } }),
  ]);

  const stats = orderSummary[0] || { totalOrders: 0, totalSpent: 0, deliveredOrders: 0 };

  return {
    summary: {
      ...stats,
      wishlistCount: Array.isArray(userDoc?.wishlist) ? userDoc.wishlist.length : 0,
    },
    recentOrders,
    recentReviews,
    monthlySpend,
  };
}

export async function getSellerDashboardAnalytics(sellerId: string) {
  const { listings, orders, reviews } = getCollections();

  const [listingStats, orderStats, monthlyRevenue, recentOrders, ratingStats] = await Promise.all([
    listings
      .aggregate([
        { $match: { sellerId, isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            views: { $sum: '$views' },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0],
              },
            },
            pendingShipments: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$paymentStatus', 'paid'] },
                      { $eq: ['$status', 'confirmed'] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $project: { _id: 0, totalOrders: 1, totalRevenue: 1, pendingShipments: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId, paymentStatus: 'paid' } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            revenue: { $sum: '$amount' },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', revenue: 1, orders: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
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
          $lookup: {
            from: 'users',
            let: { bid: '$buyerId' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $or: [{ $eq: ['$id', '$$bid'] }, { $eq: [{ $toString: '$_id' }, '$$bid'] }],
                  },
                },
              },
              { $project: { name: 1, email: 1 } },
            ],
            as: 'buyer',
          },
        },
        { $unwind: { path: '$buyer', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            amount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
            buyerName: '$buyer.name',
            listingTitle: { $ifNull: ['$listing.title', '$listingSnapshot.title'] },
          },
        },
      ])
      .toArray(),
    reviews
      .aggregate([
        { $match: { sellerId } },
        {
          $group: {
            _id: null,
            averageRating: { $avg: '$rating' },
            totalReviews: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            averageRating: { $round: ['$averageRating', 1] },
            totalReviews: 1,
          },
        },
      ])
      .toArray(),
  ]);

  const statusMap: Record<string, number> = {};
  let totalViews = 0;
  let totalListings = 0;
  for (const row of listingStats) {
    statusMap[String(row._id)] = Number(row.count || 0);
    totalViews += Number(row.views || 0);
    totalListings += Number(row.count || 0);
  }

  const ordersSummary = orderStats[0] || {
    totalOrders: 0,
    totalRevenue: 0,
    pendingShipments: 0,
  };

  return {
    listings: {
      total: totalListings,
      active: (statusMap.approved || 0) + (statusMap.active || 0),
      pending: statusMap.pending || 0,
      sold: statusMap.sold || 0,
      rejected: statusMap.rejected || 0,
      totalViews,
    },
    orders: ordersSummary,
    rating: ratingStats[0] || { averageRating: 0, totalReviews: 0 },
    monthlyRevenue,
    recentOrders,
  };
}

export async function getAdminDashboardAnalytics() {
  const { users, listings, orders, sellerApplications } = getCollections();

  const [
    roleStats,
    sellerStatusStats,
    listingStatusStats,
    orderRevenueStats,
    popularCategories,
    monthlyOrders,
    monthlyListings,
    applicationStats,
    applicationTrends,
  ] = await Promise.all([
    users
      .aggregate([
        {
          $group: {
            _id: '$role',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    users
      .aggregate([
        { $match: { role: 'seller' } },
        {
          $group: {
            _id: '$sellerStatus',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    listings
      .aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            paidOrders: {
              $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, 1, 0] },
            },
            totalRevenue: {
              $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] },
            },
          },
        },
        { $project: { _id: 0, totalOrders: 1, paidOrders: 1, totalRevenue: 1 } },
      ])
      .toArray(),
    listings
      .aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$categoryId',
            listingCount: { $sum: 1 },
            activeCount: {
              $sum: {
                $cond: [{ $in: ['$status', ['approved', 'active']] }, 1, 0],
              },
            },
          },
        },
        {
          $lookup: {
            from: 'categories',
            localField: '_id',
            foreignField: '_id',
            as: 'category',
          },
        },
        { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            categoryId: '$_id',
            name: { $ifNull: ['$category.name', 'Uncategorized'] },
            listingCount: 1,
            activeCount: 1,
          },
        },
        { $sort: { listingCount: -1 } },
        { $limit: 8 },
      ])
      .toArray(),
    orders
      .aggregate([
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            orders: { $sum: 1 },
            revenue: {
              $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$amount', 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', orders: 1, revenue: 1 } },
      ])
      .toArray(),
    listings
      .aggregate([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            listings: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', listings: 1 } },
      ])
      .toArray(),
    sellerApplications
      .aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    sellerApplications
      .aggregate([
        {
          $group: {
            _id: {
              month: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
              status: '$status',
            },
            count: { $sum: 1 },
          },
        },
        {
          $group: {
            _id: '$_id.month',
            pending: {
              $sum: { $cond: [{ $eq: ['$_id.status', 'pending'] }, '$count', 0] },
            },
            approved: {
              $sum: { $cond: [{ $eq: ['$_id.status', 'approved'] }, '$count', 0] },
            },
            rejected: {
              $sum: { $cond: [{ $eq: ['$_id.status', 'rejected'] }, '$count', 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
        {
          $project: {
            _id: 0,
            month: '$_id',
            pending: 1,
            approved: 1,
            rejected: 1,
          },
        },
      ])
      .toArray(),
  ]);

  const roleMap = Object.fromEntries(roleStats.map((r) => [String(r._id), Number(r.count || 0)]));
  const sellerMap = Object.fromEntries(
    sellerStatusStats.map((s) => [String(s._id), Number(s.count || 0)]),
  );
  const listingMap = Object.fromEntries(
    listingStatusStats.map((l) => [String(l._id), Number(l.count || 0)]),
  );
  const appMap = Object.fromEntries(
    applicationStats.map((a) => [String(a._id), Number(a.count || 0)]),
  );

  const activeListings = (listingMap.approved || 0) + (listingMap.active || 0);
  const pendingListings = listingMap.pending || 0;
  const soldListings = listingMap.sold || 0;
  const rejectedListings = listingMap.rejected || 0;

  const orderSummary = orderRevenueStats[0] || {
    totalOrders: 0,
    paidOrders: 0,
    totalRevenue: 0,
  };

  return {
    overview: {
      totalUsers: roleMap.user || 0,
      totalSellers: (sellerMap.pending || 0) + (sellerMap.approved || 0),
      pendingSellers: sellerMap.pending || 0,
      approvedSellers: sellerMap.approved || 0,
      rejectedSellers: sellerMap.rejected || 0,
      totalListings: activeListings + pendingListings + soldListings + rejectedListings,
      activeListings,
      pendingListings,
      soldListings,
      rejectedListings,
      totalOrders: orderSummary.totalOrders,
      paidOrders: orderSummary.paidOrders,
      totalRevenue: orderSummary.totalRevenue,
      pendingApplications: appMap.pending || 0,
      approvedApplications: appMap.approved || 0,
      rejectedApplications: appMap.rejected || 0,
    },
    listingDistribution: [
      { status: 'Active', count: activeListings },
      { status: 'Pending', count: pendingListings },
      { status: 'Sold', count: soldListings },
      { status: 'Rejected', count: rejectedListings },
    ],
    popularCategories,
    monthlyOrders,
    monthlyListings,
    applicationTrends,
  };
}
