import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendError, sendSuccess } from '../../utils/apiResponse.js';
import * as notificationsService from './notifications.service.js';

export const listMyNotifications = asyncHandler(async (req: Request, res: Response) => {
  const result = await notificationsService.getUserNotifications(req.user!.id);
  return sendSuccess(res, 200, 'Notifications fetched', result);
});

export const markOneRead = asyncHandler(async (req: Request, res: Response) => {
  const updated = await notificationsService.markNotificationRead(
    req.user!.id,
    String(req.params.id),
  );
  if (!updated) {
    return sendError(res, 404, 'Notification not found.');
  }
  return sendSuccess(res, 200, 'Notification marked as read');
});

export const markAllRead = asyncHandler(async (req: Request, res: Response) => {
  await notificationsService.markAllNotificationsRead(req.user!.id);
  return sendSuccess(res, 200, 'All notifications marked as read');
});
