import { Request, Response } from 'express';
import { asyncHandler } from '../../middlewares/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as aiService from './ai.service.js';

export const chatWithAssistant = asyncHandler(async (req: Request, res: Response) => {
  const result = await aiService.askShoppingAssistant(req.body);
  return sendSuccess(res, 200, 'Assistant response generated', result);
});
