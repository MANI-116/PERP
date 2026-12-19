import type { Response } from 'express';
import { ZodError } from 'zod';
import {
  CreateOrderSchema,
  deleteOrderSchema,
  rampUserSchema,
} from '../schemas.js';
import type { AuthRequest } from '../middleware.js';
import { responseManager } from '../../util.js';


function generateId() {
  return `eventCid-${Date.now() + Math.random() * 1e6}`;
}

export async function placeOrder(
  req: { body: Record<string, unknown> },
  res: Response,
) {
  try {
    const payload = CreateOrderSchema.parse(req.body);
    const orderId = generateId();
    const response = await responseManager.putRequest({
      type: 'CREATE_ORDER',
      payload: { ...payload, orderId },
    });

    return res.json({ ...response });
  } catch (error) {
    if (error instanceof ZodError) {
      console.log('invalid user payload');
      return res.status(403).json(error);
    }
    return res.status(500).send('internal server error');
  }
}

export async function cancelOrder(req: AuthRequest, res: Response) {
  try {
    const parsed = deleteOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid cancel request', issues: parsed.error.issues });
    }
    // The requester comes from the session (AuthMiddleWare), never from the body.
    const userId = req.body.userId as string;
    const response = (await responseManager.putRequest({
      type: 'DELETE_ORDER',
      payload: { ...parsed.data, userId },
    })) as { success?: boolean; error?: string } | undefined;

    if (!response?.success) {
      return res.status(400).json({ success: false, error: response?.error ?? 'cancel failed' });
    }
    return res.status(200).json(response);
  } catch (error) {
    return res.status(500).json({ error: 'internal server error' });
  }
}

export async function onramp(req: AuthRequest, res: Response) {
  try {
    const userId = req.body.userId as string;
    const parsedData = rampUserSchema.safeParse({ ...req.body, userId });
    if (!parsedData.success) {
      return res.status(400).json(parsedData.error);
    }
    const response = await responseManager.putRequest({
      type: 'RAMP_USER',
      payload: { userId, credit: parsedData.data.credit },
    });
    console.log("userId for ramp -",userId);
    console.log("response from teh engine-",response);
    return res.json(response);
  } catch (error) {
    return res.status(500).json({ error: 'internal server error' });
  }
}
