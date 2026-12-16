import { getCollections } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { buildUserIdFilter, toObjectId } from '../../utils/objectId.js';
import { createNotification } from '../notifications/notifications.service.js';
import type {
  CreateSellerApplicationInput,
  ReviewSellerApplicationInput,
} from './sellerApplications.validation.js';

export async function submitSellerApplication(
  userId: string,
  role: string,
  sellerStatus: string | null,
  input: CreateSellerApplicationInput,
) {
  if (role === 'admin') {
    throw new AppError(400, 'Admin accounts do not need a seller application.');
  }

  if (role === 'seller' && sellerStatus === 'approved') {
    throw new AppError(400, 'Your account is already an approved seller.');
  }

  const { sellerApplications } = getCollections();
  const pending = await sellerApplications.findOne({ userId, status: 'pending' });
  if (pending) {
    throw new AppError(409, 'You already have a seller application under review.');
  }

  const doc = {
    userId,
    businessName: input.businessName,
    businessDescription: input.businessDescription,
    nidOrDocument: input.nidOrDocument,
    status: 'pending' as const,
    createdAt: new Date(),
  };

  const result = await sellerApplications.insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function getMySellerApplication(userId: string) {
  const { sellerApplications } = getCollections();
  return sellerApplications.findOne({ userId }, { sort: { createdAt: -1 } });
}

export async function listSellerApplications(status?: string) {
  const { sellerApplications } = getCollections();
  const filter: Record<string, unknown> = {};
  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    filter.status = status;
  }

  return sellerApplications
    .aggregate([
      { $match: filter },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: 'users',
          let: { applicantId: '$userId' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $or: [
                    { $eq: ['$id', '$$applicantId'] },
                    { $eq: [{ $toString: '$_id' }, '$$applicantId'] },
                  ],
                },
              },
            },
            {
              $project: {
                name: 1,
                email: 1,
                profileImage: 1,
                phone: 1,
                role: 1,
                sellerStatus: 1,
              },
            },
          ],
          as: 'applicant',
        },
      },
      { $unwind: { path: '$applicant', preserveNullAndEmptyArrays: true } },
    ])
    .toArray();
}

export async function reviewSellerApplication(
  applicationId: string,
  adminId: string,
  input: ReviewSellerApplicationInput,
) {
  const appObjectId = toObjectId(applicationId);
  if (!appObjectId) {
    throw new AppError(400, 'Invalid seller application ID.');
  }

  const { sellerApplications, users } = getCollections();
  const application = await sellerApplications.findOne({ _id: appObjectId });
  if (!application) {
    throw new AppError(404, 'Seller application not found.');
  }

  if (application.status !== 'pending') {
    throw new AppError(400, `Application has already been ${application.status}.`);
  }

  const now = new Date();
  const updatedApp = await sellerApplications.findOneAndUpdate(
    { _id: appObjectId },
    {
      $set: {
        status: input.status,
        reviewedBy: adminId,
        reviewedAt: now,
      },
    },
    { returnDocument: 'after' },
  );

  if (input.status === 'approved') {
    await users.updateOne(buildUserIdFilter(application.userId), {
      $set: {
        role: 'seller',
        sellerStatus: 'approved',
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        updatedAt: now,
      },
    });

    await createNotification({
      userId: application.userId,
      title: 'Seller Application Approved',
      message: `Congratulations! Your application for "${application.businessName}" was approved. You now have access to the Seller Dashboard.`,
      type: 'seller',
      link: '/dashboard/seller',
    });
  } else {
    await createNotification({
      userId: application.userId,
      title: 'Seller Application Rejected',
      message: `Your seller application for "${application.businessName}" was not approved at this time.`,
      type: 'seller',
      link: '/dashboard/user/become-seller',
    });
  }

  return updatedApp;
}
