import { getCollections } from '../../config/db.js';
import type { AuthenticatedUser } from '../../types/domain.js';
import { AppError } from '../../utils/appError.js';
import { toObjectId } from '../../utils/objectId.js';
import { escapeRegex } from '../../utils/regex.js';
import { createNotification } from '../notifications/notifications.service.js';
import type { CreateOrderInput } from './orders.validation.js';

const ORDER_ENRICHMENT_STAGES = [
  {
    $lookup: {
      from: 'listings',
      localField: 'listingId',
      foreignField: '_id',
      as: 'listingDoc',
    },
  },
  { $unwind: { path: '$listingDoc', preserveNullAndEmptyArrays: true } },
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
        { $project: { _id: 1, id: 1, name: 1, email: 1, phone: 1, profileImage: 1 } },
      ],
      as: 'buyerDoc',
    },
  },
  { $unwind: { path: '$buyerDoc', preserveNullAndEmptyArrays: true } },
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
            email: 1,
            phone: 1,
            businessName: 1,
            profileImage: 1,
          },
        },
      ],
      as: 'sellerDoc',
    },
  },
  { $unwind: { path: '$sellerDoc', preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: 'payments',
      localField: '_id',
      foreignField: 'orderId',
      as: 'paymentDocs',
    },
  },
  {
    $lookup: {
      from: 'reviews',
      localField: '_id',
      foreignField: 'orderId',
      as: 'reviewDoc',
    },
  },
  { $unwind: { path: '$reviewDoc', preserveNullAndEmptyArrays: true } },
  {
    $addFields: {
      listing: {
        _id: '$listingDoc._id',
        title: { $ifNull: ['$listingDoc.title', '$listingSnapshot.title'] },
        images: {
          $ifNull: ['$listingDoc.images', ['$listingSnapshot.image']],
        },
        condition: { $ifNull: ['$listingDoc.condition', '$listingSnapshot.condition'] },
        location: { $ifNull: ['$listingDoc.location', '$listingSnapshot.location'] },
        status: '$listingDoc.status',
      },
      buyer: '$buyerDoc',
      seller: '$sellerDoc',
      payment: {
        $arrayElemAt: [
          {
            $filter: {
              input: '$paymentDocs',
              as: 'p',
              cond: { $in: ['$$p.status', ['paid', 'refunded']] },
            },
          },
          0,
        ],
      },
      review: '$reviewDoc',
    },
  },
  {
    $project: {
      listingDoc: 0,
      buyerDoc: 0,
      sellerDoc: 0,
      paymentDocs: 0,
      reviewDoc: 0,
    },
  },
];

export async function createOrder(buyerId: string, input: CreateOrderInput) {
  const listingOid = toObjectId(input.listingId);
  if (!listingOid) {
    throw new AppError(400, 'Invalid listing ID.');
  }

  const { listings, orders } = getCollections();
  const listing = await listings.findOne({
    _id: listingOid,
    isDeleted: { $ne: true },
  });

  if (!listing) {
    throw new AppError(404, 'Listing not found.');
  }

  if (!['approved', 'active'].includes(listing.status)) {
    throw new AppError(400, 'This listing is not available for purchase.');
  }

  if (listing.sellerId === buyerId) {
    throw new AppError(400, 'You cannot purchase your own listing.');
  }

  // Run duplicate-paid and pending-order checks in parallel to minimize latency
  const [paidOrder, existingPending] = await Promise.all([
    orders.findOne({
      listingId: listingOid,
      paymentStatus: 'paid',
    }),
    orders.findOne({
      listingId: listingOid,
      buyerId,
      status: 'pending',
      paymentStatus: { $in: ['unpaid', 'failed'] },
    }),
  ]);
  if (paidOrder) {
    throw new AppError(409, 'This item has already been purchased by another buyer.');
  }

  const now = new Date();
  if (existingPending) {
    const updated = await orders.findOneAndUpdate(
      { _id: existingPending._id },
      {
        $set: {
          amount: listing.price,
          shippingAddress: input.shippingAddress,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    return updated;
  }

  // Never trust frontend prices: always compute amount strictly from the database listing price
  const doc = {
    buyerId,
    sellerId: listing.sellerId,
    listingId: listingOid,
    amount: listing.price,
    status: 'pending' as const,
    paymentStatus: 'unpaid' as const,
    shippingAddress: input.shippingAddress,
    listingSnapshot: {
      title: listing.title,
      image: listing.images[0] || '',
      price: listing.price,
      condition: listing.condition,
      location: listing.location,
    },
    createdAt: now,
    updatedAt: now,
  };

  const result = await orders.insertOne(doc);

  void createNotification({
    userId: listing.sellerId,
    title: 'New Order Placed',
    message: `A buyer placed an order for "${listing.title}" (${listing.price} BDT).`,
    type: 'order',
    link: '/dashboard/seller/sales',
  }).catch((err) => {
    console.warn('[Order Notification Warning]:', (err as Error).message);
  });

  return { _id: result.insertedId, ...doc };
}

export async function getOrdersForBuyer(buyerId: string) {
  const { orders } = getCollections();
  return orders
    .aggregate([
      { $match: { buyerId } },
      { $sort: { createdAt: -1 } },
      ...ORDER_ENRICHMENT_STAGES,
    ])
    .toArray();
}

export async function getOrdersForSeller(sellerId: string) {
  const { orders } = getCollections();
  return orders
    .aggregate([
      { $match: { sellerId } },
      { $sort: { createdAt: -1 } },
      ...ORDER_ENRICHMENT_STAGES,
    ])
    .toArray();
}

export async function getOrderDetails(orderId: string, requester: AuthenticatedUser) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders } = getCollections();
  const rows = await orders
    .aggregate([{ $match: { _id: orderOid } }, ...ORDER_ENRICHMENT_STAGES])
    .toArray();

  const order = rows[0];
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (
    requester.role !== 'admin' &&
    order.buyerId !== requester.id &&
    order.sellerId !== requester.id
  ) {
    throw new AppError(403, 'You do not have permission to view this order.');
  }

  return order;
}

export async function markOrderShipped(orderId: string, sellerId: string) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (order.sellerId !== sellerId) {
    throw new AppError(403, 'Only the listing seller can mark this order as shipped.');
  }

  if (order.paymentStatus !== 'paid') {
    throw new AppError(400, 'Only paid orders can be marked as shipped.');
  }

  if (order.status !== 'confirmed') {
    throw new AppError(400, `Cannot mark order as shipped when status is "${order.status}".`);
  }

  const updated = await orders.findOneAndUpdate(
    { _id: orderOid },
    { $set: { status: 'shipped', updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  void createNotification({
    userId: order.buyerId,
    title: 'Order Shipped',
    message: 'Your order has been shipped by the seller. Mark it as delivered once received!',
    type: 'order',
    link: `/dashboard/user/orders/${orderId}`,
  }).catch((err) => {
    console.warn('[Ship Notification Warning]:', (err as Error).message);
  });

  return updated;
}

export async function markOrderDelivered(orderId: string, requester: AuthenticatedUser) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  const isBuyer = order.buyerId === requester.id;
  const isSeller = order.sellerId === requester.id;
  if (!isBuyer && !isSeller && requester.role !== 'admin') {
    throw new AppError(403, 'You do not have permission to update this order.');
  }

  if (order.paymentStatus !== 'paid') {
    throw new AppError(400, 'Only paid orders can be marked as delivered.');
  }

  if (!['confirmed', 'shipped'].includes(order.status)) {
    throw new AppError(400, `Cannot mark order as delivered when status is "${order.status}".`);
  }

  if (isBuyer && order.status !== 'shipped') {
    throw new AppError(400, 'Buyer can confirm delivery after the seller ships the item.');
  }

  const updated = await orders.findOneAndUpdate(
    { _id: orderOid },
    { $set: { status: 'delivered', updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  void createNotification({
    userId: isBuyer ? order.sellerId : order.buyerId,
    title: 'Order Delivered',
    message: isBuyer
      ? 'The buyer confirmed delivery of the order.'
      : 'The seller marked your order as delivered. You can now leave a review!',
    type: 'order',
    link: isBuyer ? '/dashboard/seller/sales' : `/dashboard/user/orders/${orderId}`,
  }).catch((err) => {
    console.warn('[Deliver Notification Warning]:', (err as Error).message);
  });

  return updated;
}

export async function cancelBuyerOrder(orderId: string, buyerId: string) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (order.buyerId !== buyerId) {
    throw new AppError(403, 'You can only cancel your own orders.');
  }

  if (order.paymentStatus === 'paid') {
    throw new AppError(400, 'Paid orders cannot be cancelled directly. Request an admin refund.');
  }

  if (order.status !== 'pending') {
    throw new AppError(400, `Cannot cancel an order with status "${order.status}".`);
  }

  return orders.findOneAndUpdate(
    { _id: orderOid },
    { $set: { status: 'cancelled', updatedAt: new Date() } },
    { returnDocument: 'after' },
  );
}

export async function adminListOrders(query: {
  search?: string;
  status?: string;
  paymentStatus?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}) {
  const { orders } = getCollections();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const match: Record<string, unknown> = {};
  if (query.status && query.status !== 'all') {
    match.status = query.status;
  }
  if (query.paymentStatus && query.paymentStatus !== 'all') {
    match.paymentStatus = query.paymentStatus;
  }
  if (query.startDate || query.endDate) {
    const dateRange: Record<string, Date> = {};
    if (query.startDate) dateRange.$gte = new Date(query.startDate);
    if (query.endDate) dateRange.$lte = new Date(query.endDate);
    match.createdAt = dateRange;
  }

  const pipeline: Record<string, unknown>[] = [
    { $match: match },
    { $sort: { createdAt: -1 } },
    ...ORDER_ENRICHMENT_STAGES,
  ];

  if (query.search?.trim()) {
    const term = query.search.trim();
    const regex = new RegExp(escapeRegex(term), 'i');
    const oid = toObjectId(term);
    pipeline.push({
      $match: {
        $or: [
          ...(oid ? [{ _id: oid }] : []),
          { 'buyer.name': regex },
          { 'buyer.email': regex },
          { 'seller.name': regex },
          { 'listing.title': regex },
        ],
      },
    });
  }

  const [countRes, items] = await Promise.all([
    orders.aggregate([...pipeline, { $count: 'total' }]).toArray(),
    orders.aggregate([...pipeline, { $skip: skip }, { $limit: limit }]).toArray(),
  ]);

  const total = Number((countRes[0] as { total?: number } | undefined)?.total || 0);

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

export async function adminRefundOrder(orderId: string) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders, payments, listings } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (order.paymentStatus !== 'paid') {
    throw new AppError(400, 'Only paid orders can be refunded.');
  }

  if (order.status === 'refunded') {
    throw new AppError(400, 'Order has already been refunded.');
  }

  const now = new Date();
  const updatedOrder = await orders.findOneAndUpdate(
    { _id: orderOid },
    { $set: { status: 'refunded', paymentStatus: 'refunded', updatedAt: now } },
    { returnDocument: 'after' },
  );

  await payments.updateMany(
    { orderId: orderOid, status: 'paid' },
    { $set: { status: 'refunded' } },
  );

  // Restore listing availability if it was marked sold for this order
  await listings.updateOne(
    { _id: order.listingId, status: 'sold' },
    { $set: { status: 'approved', updatedAt: now } },
  );

  await Promise.all([
    createNotification({
      userId: order.buyerId,
      title: 'Order Refunded',
      message: `Your order (${order.amount} BDT) has been refunded by an administrator.`,
      type: 'payment',
      link: `/dashboard/user/orders/${orderId}`,
    }),
    createNotification({
      userId: order.sellerId,
      title: 'Order Refunded',
      message: `An order for your listing (${order.amount} BDT) was refunded by an administrator.`,
      type: 'order',
      link: '/dashboard/seller/sales',
    }),
  ]);

  return updatedOrder;
}
