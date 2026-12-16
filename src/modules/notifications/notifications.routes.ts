import { Router } from 'express';
import { verifyAuth } from '../../middlewares/auth.middleware.js';
import * as notificationsController from './notifications.controller.js';

const router = Router();

router.use(verifyAuth);
router.get('/', notificationsController.listMyNotifications);
router.patch('/read-all', notificationsController.markAllRead);
router.patch('/:id/read', notificationsController.markOneRead);

export const notificationsRoutes = router;
