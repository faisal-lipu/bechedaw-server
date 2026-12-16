import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as categoriesService from './categories.service.js';

export const getCategories = asyncHandler(async (req: Request, res: Response) => {
  const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'admin';
  const items = await categoriesService.listCategories({ includeInactive });
  return sendSuccess(res, 200, 'Categories fetched successfully', items);
});

export const getCategory = asyncHandler(async (req: Request, res: Response) => {
  const category = await categoriesService.getCategoryById(String(req.params.id));
  return sendSuccess(res, 200, 'Category fetched successfully', category);
});

export const createCategory = asyncHandler(async (req: Request, res: Response) => {
  const created = await categoriesService.createCategory(req.body);
  return sendSuccess(res, 201, 'Category created successfully', created);
});

export const updateCategory = asyncHandler(async (req: Request, res: Response) => {
  const updated = await categoriesService.updateCategory(String(req.params.id), req.body);
  return sendSuccess(res, 200, 'Category updated successfully', updated);
});

export const deleteCategory = asyncHandler(async (req: Request, res: Response) => {
  await categoriesService.deleteCategory(String(req.params.id));
  return sendSuccess(res, 200, 'Category deleted successfully');
});
