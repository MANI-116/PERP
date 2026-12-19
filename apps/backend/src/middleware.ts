import type { Request, Response, NextFunction } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config';
export interface CustomJwtResponse extends JwtPayload {
  userId: string;
}

export interface AuthRequest extends Request {
  userId?: string;
}

export function AuthMiddleWare(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const token = req.cookies.Authorization;
  if (token === undefined) {
    res.status(400).json({ message: 'cookie not found' });
    return;
  }

  const passcode = config.JWT_PASS;
  
  if (passcode === undefined) {
    console.log('env not loaded');
    res.status(500).json({ message: 'env not found error' });
    return;
  }

  try {
    const tokenData = jwt.verify(token, passcode) as CustomJwtResponse;
    if (typeof tokenData === 'string') {
      throw new Error('expected customJwt but got string');
    }
    console.log('token data', tokenData);
    if(!req.body) req.body ={};
    req.body.userId = tokenData.userId;
    next();
  } catch (error) {
    console.log('error on authentication', error);
    res.status(400).json({ message: 'error on authorization', error });
  }
}

/**
 * Guards admin routes with the x-admin-token header. Fails closed: when
 * ADMIN_TOKEN is not configured every admin request is refused.
 */
export function AdminTokenMiddleware(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) {
    res.status(503).json({ message: 'admin access is not configured' });
    return;
  }
  const given = req.header('x-admin-token') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    res.status(401).json({ message: 'invalid admin token' });
    return;
  }
  next();
}
