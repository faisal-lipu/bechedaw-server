import { getCollections } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { toObjectId } from '../../utils/objectId.js';
import { escapeRegex } from '../../utils/regex.js';
import type { CreateCategoryInput, UpdateCategoryInput } from './categories.validation.js';

export async function listCategories(options: { includeInactive?: boolean } = {}) {
  const { categories } = getCollections();

  const matchStage = options.includeInactive ? {} : { isActive: true };

  return categories
    .aggregate([
      { $match: matchStage },
      {
        $lookup: {
          from: 'listings',
          let: { categoryId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$categoryId', '$$categoryId'] },
                status: { $in: ['approved', 'active'] },
                isDeleted: { $ne: true },
              },
            },
            { $count: 'count' },
          ],
          as: 'listingStats',
        },
      },
      {
        $addFields: {
          listingCount: {
            $ifNull: [{ $arrayElemAt: ['$listingStats.count', 0] }, 0],
          },
        },
      },
      { $project: { listingStats: 0 } },
      { $sort: { name: 1 } },
    ])
    .toArray();
}

export async function getCategoryById(id: string) {
  const objectId = toObjectId(id);
  if (!objectId) {
    throw new AppError(400, 'Invalid category ID.');
  }

  const { categories } = getCollections();
  const category = await categories.findOne({ _id: objectId });
  if (!category) {
    throw new AppError(404, 'Category not found.');
  }

  return category;
}

export async function createCategory(input: CreateCategoryInput) {
  const { categories } = getCollections();
  const existing = await categories.findOne({
    name: { $regex: `^${escapeRegex(input.name)}$`, $options: 'i' },
  });

  if (existing) {
    throw new AppError(409, 'A category with this name already exists.');
  }

  const doc = {
    name: input.name,
    description: input.description,
    image: input.image,
    isActive: input.isActive ?? true,
    createdAt: new Date(),
  };

  const result = await categories.insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  const objectId = toObjectId(id);
  if (!objectId) {
    throw new AppError(400, 'Invalid category ID.');
  }

  const { categories } = getCollections();
  if (input.name) {
    const duplicate = await categories.findOne({
      _id: { $ne: objectId },
      name: { $regex: `^${escapeRegex(input.name)}$`, $options: 'i' },
    });
    if (duplicate) {
      throw new AppError(409, 'Another category with this name already exists.');
    }
  }

  const updated = await categories.findOneAndUpdate(
    { _id: objectId },
    { $set: input },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new AppError(404, 'Category not found.');
  }

  return updated;
}

export async function deleteCategory(id: string) {
  const objectId = toObjectId(id);
  if (!objectId) {
    throw new AppError(400, 'Invalid category ID.');
  }

  const { categories, listings } = getCollections();
  const attachedCount = await listings.countDocuments({
    categoryId: objectId,
    isDeleted: { $ne: true },
  });

  if (attachedCount > 0) {
    throw new AppError(
      409,
      `Cannot delete category because ${attachedCount} listing(s) are still attached to it.`,
    );
  }

  const result = await categories.deleteOne({ _id: objectId });
  if (result.deletedCount === 0) {
    throw new AppError(404, 'Category not found.');
  }
}
