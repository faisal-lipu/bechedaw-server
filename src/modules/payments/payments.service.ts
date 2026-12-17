import crypto from 'crypto';
import Stripe from 'stripe';
import { getCollections } from '../../config/db.js';
import { env } from '../../config/env.js';
import type { OrderDocument, PaymentDocument } from '../../types/domain.js';
import { AppError } from '../../utils/appError.js';
import { buildUserIdFilter, toObjectId } from '../../utils/objectId.js';
import { createNotification } from '../notifications/notifications.service.js';

function getSslCommerzBaseUrl() {
  return env.sslcommerzIsSandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

export function getPrimaryClientUrl() {
  return env.clientUrl.split(',')[0]?.trim() || 'http://localhost:3000';
}

export function getAvailablePaymentMethods() {
  return {
    stripe: Boolean(env.stripeSecretKey),
    sslcommerz: Boolean(env.sslcommerzStoreId && env.sslcommerzStorePassword),
  };
}

async function prepareOrderForPayment(orderId: string, buyerId: string) {
  const orderOid = toObjectId(orderId);
  if (!orderOid) {
    throw new AppError(400, 'Invalid order ID.');
  }

  const { orders, payments, users, listings } = getCollections();
  const order = await orders.findOne({ _id: orderOid });
  if (!order) {
    throw new AppError(404, 'Order not found.');
  }

  if (order.buyerId !== buyerId) {
    throw new AppError(403, 'You can only pay for your own orders.');
  }

  if (order.status === 'cancelled' || order.status === 'refunded') {
    throw new AppError(400, `Cannot initiate payment for a ${order.status} order.`);
  }

  if (order.paymentStatus === 'paid') {
    throw new AppError(409, 'This order has already been paid.');
  }

  const existingPaidPayment = await payments.findOne({
    orderId: orderOid,
    status: 'paid',
  });
  if (existingPaidPayment) {
    throw new AppError(
      409,
      'Duplicate payment prevented: a paid transaction already exists for this order.',
    );
  }

  const listing = await listings.findOne({ _id: order.listingId });
  if (!listing || listing.isDeleted || !['approved', 'active'].includes(listing.status)) {
    throw new AppError(400, 'This listing is no longer available for purchase.');
  }

  const buyer = await users.findOne(buildUserIdFilter(buyerId));
  if (!buyer) {
    throw new AppError(404, 'Buyer account not found.');
  }

  // Always compute payable amount strictly from database listing price
  const payableAmount = Number(listing.price);
  if (payableAmount !== order.amount) {
    await orders.updateOne(
      { _id: orderOid },
      { $set: { amount: payableAmount, updatedAt: new Date() } },
    );
  }

  const transactionId = `BDW-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const serverBase = env.betterAuthUrl.replace(/\/$/, '');

  return {
    order,
    orderOid,
    listing,
    buyer,
    payableAmount,
    transactionId,
    serverBase,
  };
}

async function finalizeSuccessfulPayment(
  paymentRecord: PaymentDocument,
  order: OrderDocument,
  gatewayResponse: Record<string, unknown>,
) {
  const { payments, orders, listings } = getCollections();
  const now = new Date();

  await Promise.all([
    payments.updateOne(
      { _id: paymentRecord._id },
      {
        $set: {
          status: 'paid',
          gatewayResponse,
        },
      },
    ),
    orders.updateOne(
      { _id: order._id },
      {
        $set: {
          paymentStatus: 'paid',
          status: 'confirmed',
          updatedAt: now,
        },
      },
    ),
    listings.updateOne(
      { _id: order.listingId },
      {
        $set: {
          status: 'sold',
          isFeatured: false,
          updatedAt: now,
        },
      },
    ),
  ]);

  await Promise.all([
    createNotification({
      userId: order.buyerId,
      title: 'Payment Successful',
      message: `Your payment of ${paymentRecord.amount} BDT (${paymentRecord.transactionId}) succeeded. Order confirmed!`,
      type: 'payment',
      link: `/dashboard/user/orders/${String(order._id)}`,
    }),
    createNotification({
      userId: order.sellerId,
      title: 'Payment Received for Order',
      message: `An order (${paymentRecord.amount} BDT) has been paid and confirmed. Please ship the item.`,
      type: 'order',
      link: '/dashboard/seller/sales',
    }),
  ]);
}

export async function initStripePayment(orderId: string, buyerId: string) {
  if (!env.stripeSecretKey) {
    throw new AppError(
      503,
      'Stripe secret key is not configured on the server. Set STRIPE_SECRET_KEY in .env.',
    );
  }

  const { order, orderOid, listing, buyer, payableAmount, transactionId, serverBase } =
    await prepareOrderForPayment(orderId, buyerId);

  const stripe = new Stripe(env.stripeSecretKey);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: buyer.email,
    line_items: [
      {
        price_data: {
          currency: 'bdt',
          unit_amount: Math.round(payableAmount * 100),
          product_data: {
            name: listing.title.slice(0, 200),
            description: `${listing.condition.toUpperCase()} • ${listing.location}`,
            ...(listing.images?.[0] ? { images: [listing.images[0]] } : {}),
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      orderId: String(order._id),
      transactionId,
      buyerId,
    },
    success_url: `${serverBase}/api/payments/stripe/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${serverBase}/api/payments/stripe/cancel?tranId=${encodeURIComponent(transactionId)}`,
  });

  if (!session.url) {
    throw new AppError(502, 'Failed to initialize Stripe checkout URL.');
  }

  const { payments } = getCollections();
  await payments.insertOne({
    orderId: orderOid,
    transactionId,
    amount: payableAmount,
    method: 'stripe',
    status: 'pending',
    gatewayResponse: {
      sessionId: session.id,
      paymentStatus: session.payment_status,
    },
    createdAt: new Date(),
  });

  return {
    gatewayUrl: session.url,
    transactionId,
    amount: payableAmount,
  };
}

export async function verifyAndFinalizeStripe(sessionId: string) {
  if (!env.stripeSecretKey) {
    throw new AppError(503, 'Stripe is not configured on the server.');
  }

  if (!sessionId.trim()) {
    throw new AppError(400, 'Missing Stripe checkout session ID.');
  }

  const stripe = new Stripe(env.stripeSecretKey);
  const session = await stripe.checkout.sessions.retrieve(sessionId.trim());

  const tranId = session.metadata?.transactionId?.trim();
  if (!tranId) {
    throw new AppError(400, 'Stripe session is missing transaction metadata.');
  }

  const { payments, orders } = getCollections();
  const paymentRecord = await payments.findOne({ transactionId: tranId });
  if (!paymentRecord) {
    throw new AppError(404, 'Payment record not found for transaction ID.');
  }

  const order = await orders.findOne({ _id: paymentRecord.orderId });
  if (!order) {
    throw new AppError(404, 'Associated order not found.');
  }

  if (paymentRecord.status === 'paid' && order.paymentStatus === 'paid') {
    return {
      orderId: String(order._id),
      transactionId: tranId,
      alreadyVerified: true,
    };
  }

  if (order.paymentStatus === 'paid') {
    throw new AppError(409, 'Order has already been paid via another transaction.');
  }

  const expectedMinorUnits = Math.round(paymentRecord.amount * 100);
  const amountMatches = session.amount_total === expectedMinorUnits;

  if (session.payment_status !== 'paid' || !amountMatches) {
    await payments.updateOne(
      { _id: paymentRecord._id },
      {
        $set: {
          status: 'failed',
          gatewayResponse: {
            sessionId: session.id,
            paymentStatus: session.payment_status,
            amountTotal: session.amount_total,
          },
        },
      },
    );
    await orders.updateOne(
      { _id: order._id, paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'failed', updatedAt: new Date() } },
    );
    throw new AppError(400, 'Server-side Stripe payment verification failed.');
  }

  await finalizeSuccessfulPayment(paymentRecord, order, {
    sessionId: session.id,
    paymentIntent: session.payment_intent,
    paymentStatus: session.payment_status,
    amountTotal: session.amount_total,
    currency: session.currency,
  });

  return {
    orderId: String(order._id),
    transactionId: tranId,
    alreadyVerified: false,
  };
}

export async function initSslCommerzPayment(orderId: string, buyerId: string) {
  if (!env.sslcommerzStoreId || !env.sslcommerzStorePassword) {
    throw new AppError(
      503,
      'SSLCommerz credentials are not configured on the server. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD in .env.',
    );
  }

  const { order, orderOid, listing, buyer, payableAmount, transactionId, serverBase } =
    await prepareOrderForPayment(orderId, buyerId);

  const params = new URLSearchParams({
    store_id: env.sslcommerzStoreId,
    store_passwd: env.sslcommerzStorePassword,
    total_amount: String(payableAmount),
    currency: 'BDT',
    tran_id: transactionId,
    success_url: `${serverBase}/api/payments/sslcommerz/success`,
    fail_url: `${serverBase}/api/payments/sslcommerz/fail`,
    cancel_url: `${serverBase}/api/payments/sslcommerz/cancel`,
    ipn_url: `${serverBase}/api/payments/sslcommerz/ipn`,
    shipping_method: 'Courier',
    product_name: listing.title.slice(0, 200),
    product_category: 'Pre-Owned Goods',
    product_profile: 'physical-goods',
    cus_name: order.shippingAddress.fullName || buyer.name,
    cus_email: buyer.email,
    cus_add1: order.shippingAddress.street,
    cus_city: order.shippingAddress.city,
    cus_postcode: order.shippingAddress.postalCode || '1000',
    cus_country: 'Bangladesh',
    cus_phone: order.shippingAddress.phone || buyer.phone || '01700000000',
    ship_name: order.shippingAddress.fullName,
    ship_add1: order.shippingAddress.street,
    ship_city: order.shippingAddress.city,
    ship_postcode: order.shippingAddress.postalCode || '1000',
    ship_country: 'Bangladesh',
    value_a: String(order._id),
    value_b: buyerId,
  });

  const response = await fetch(`${getSslCommerzBaseUrl()}/gwprocess/v4/api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const gatewayData = (await response.json()) as {
    status?: string;
    GatewayPageURL?: string;
    failedreason?: string;
    sessionkey?: string;
  };

  if (!response.ok || gatewayData.status !== 'SUCCESS' || !gatewayData.GatewayPageURL) {
    throw new AppError(
      502,
      gatewayData.failedreason || 'Failed to initialize SSLCommerz payment session.',
    );
  }

  const { payments } = getCollections();
  await payments.insertOne({
    orderId: orderOid,
    transactionId,
    amount: payableAmount,
    method: 'sslcommerz',
    status: 'pending',
    gatewayResponse: {
      initStatus: gatewayData.status,
      sessionkey: gatewayData.sessionkey,
    },
    createdAt: new Date(),
  });

  return {
    gatewayUrl: gatewayData.GatewayPageURL,
    transactionId,
    amount: payableAmount,
  };
}

export async function verifyAndFinalizeSslCommerz(payload: {
  tran_id?: string;
  val_id?: string;
  status?: string;
}) {
  const tranId = payload.tran_id?.trim();
  const valId = payload.val_id?.trim();

  if (!tranId || !valId) {
    throw new AppError(400, 'Missing SSLCommerz transaction or validation ID.');
  }

  const { payments, orders } = getCollections();
  const paymentRecord = await payments.findOne({ transactionId: tranId });
  if (!paymentRecord) {
    throw new AppError(404, 'Payment record not found for transaction ID.');
  }

  const order = await orders.findOne({ _id: paymentRecord.orderId });
  if (!order) {
    throw new AppError(404, 'Associated order not found.');
  }

  if (paymentRecord.status === 'paid' && order.paymentStatus === 'paid') {
    return {
      orderId: String(order._id),
      transactionId: tranId,
      alreadyVerified: true,
    };
  }

  if (order.paymentStatus === 'paid') {
    throw new AppError(409, 'Order has already been paid via another transaction.');
  }

  const validationUrl = new URL(`${getSslCommerzBaseUrl()}/validator/api/validationserverAPI.php`);
  validationUrl.searchParams.set('val_id', valId);
  validationUrl.searchParams.set('store_id', env.sslcommerzStoreId);
  validationUrl.searchParams.set('store_passwd', env.sslcommerzStorePassword);
  validationUrl.searchParams.set('format', 'json');

  const valResponse = await fetch(validationUrl.toString());
  const validation = (await valResponse.json()) as {
    status?: string;
    tran_id?: string;
    amount?: string;
    currency_amount?: string;
    val_id?: string;
    card_type?: string;
  };

  const isValidStatus = validation.status === 'VALID' || validation.status === 'VALIDATED';
  const verifiedAmount = Number(validation.amount || validation.currency_amount || 0);
  const amountMatches = Math.abs(verifiedAmount - paymentRecord.amount) < 0.05;

  if (!valResponse.ok || !isValidStatus || validation.tran_id !== tranId || !amountMatches) {
    await payments.updateOne(
      { _id: paymentRecord._id },
      { $set: { status: 'failed', gatewayResponse: validation as Record<string, unknown> } },
    );
    await orders.updateOne(
      { _id: order._id, paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'failed', updatedAt: new Date() } },
    );
    throw new AppError(400, 'Server-side SSLCommerz payment verification failed.');
  }

  await finalizeSuccessfulPayment(paymentRecord, order, validation as Record<string, unknown>);

  return {
    orderId: String(order._id),
    transactionId: tranId,
    alreadyVerified: false,
  };
}

export async function markPaymentFailedOrCancelled(
  tranId: string | undefined,
  outcome: 'failed' | 'cancelled',
) {
  if (!tranId) {
    return { orderId: '' };
  }

  const { payments, orders } = getCollections();
  const paymentRecord = await payments.findOne({ transactionId: tranId });
  if (!paymentRecord) {
    return { orderId: '' };
  }

  if (paymentRecord.status === 'pending') {
    await payments.updateOne(
      { _id: paymentRecord._id },
      { $set: { status: 'failed', gatewayResponse: { outcome } } },
    );
    await orders.updateOne(
      { _id: paymentRecord.orderId, paymentStatus: { $ne: 'paid' } },
      { $set: { paymentStatus: 'failed', updatedAt: new Date() } },
    );
  }

  return { orderId: String(paymentRecord.orderId) };
}

export async function getUserPaymentHistory(userId: string) {
  const { payments } = getCollections();

  return payments
    .aggregate([
      {
        $lookup: {
          from: 'orders',
          localField: 'orderId',
          foreignField: '_id',
          as: 'order',
        },
      },
      { $unwind: '$order' },
      {
        $match: {
          $or: [{ 'order.buyerId': userId }, { 'order.sellerId': userId }],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $project: {
          _id: 1,
          orderId: 1,
          transactionId: 1,
          amount: 1,
          method: 1,
          status: 1,
          createdAt: 1,
          orderStatus: '$order.status',
          buyerId: '$order.buyerId',
          sellerId: '$order.sellerId',
          listingTitle: '$order.listingSnapshot.title',
        },
      },
    ])
    .toArray();
}

export async function adminListTransactions(query: {
  status?: string;
  page?: number;
  limit?: number;
}) {
  const { payments } = getCollections();
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {};
  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  const [items, total] = await Promise.all([
    payments
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: skip },
        { $limit: limit },
        {
          $lookup: {
            from: 'orders',
            localField: 'orderId',
            foreignField: '_id',
            as: 'order',
          },
        },
        { $unwind: { path: '$order', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: 'users',
            let: { bid: '$order.buyerId' },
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
          $lookup: {
            from: 'users',
            let: { sid: '$order.sellerId' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $or: [{ $eq: ['$id', '$$sid'] }, { $eq: [{ $toString: '$_id' }, '$$sid'] }],
                  },
                },
              },
              { $project: { name: 1, email: 1, businessName: 1 } },
            ],
            as: 'seller',
          },
        },
        { $unwind: { path: '$seller', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            orderId: 1,
            transactionId: 1,
            amount: 1,
            method: 1,
            status: 1,
            createdAt: 1,
            buyer: 1,
            seller: 1,
            listingTitle: '$order.listingSnapshot.title',
          },
        },
      ])
      .toArray(),
    payments.countDocuments(filter),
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
