import type { Express } from 'express';
import { AdminTokenMiddleware, AuthMiddleWare } from '../middleware.js';
import { createMarket } from '../handlers/admin.js';
import { signup, signin } from '../handlers/auth.js';
import { placeOrder, cancelOrder, onramp } from '../handlers/trade.js';
import {
  getEquity,
  getOpenPositions,
  getOpenOrders,
  getAllOrders,
  getFills,
  getMarkets,
  getDepth,
  getOi,
  getCandles,
  getTicker,
  getTickers
} from '../handlers/queries.js';
import { createHealthRoutes } from '../handlers/health.js';
import { createDemoSignin } from '../handlers/demo.js';

export function registerRoutes(app: Express) {
  // Health for the Waking screen. Plain GET /health (Fly's check) stays in index.ts.
  const health = createHealthRoutes();
  app.get('/health/engine', health.engine);
  app.get('/health/account', health.account);

  app.get('/candles/:marketId', getCandles);

  // Tickers (24h stats derived from candles)
  app.get('/ticker/:marketId', getTicker);
  app.get('/tickers', getTickers);
  // Admin
  app.post('/admin/market', AdminTokenMiddleware, createMarket);

  // Markets
  app.get('/markets', getMarkets);

  // Auth
  app.post('/signup', signup);
  app.post('/signin', signin);
  app.post('/signin/demo', createDemoSignin());

  // Account
  app.post('/onramp', AuthMiddleWare, onramp);

  // Trading
  app.post('/order', AuthMiddleWare, placeOrder);
  app.delete('/order', AuthMiddleWare, cancelOrder);

  // Data queries
  app.get('/equity/available', AuthMiddleWare, getEquity);
  app.get('/positions/open/:marketId', AuthMiddleWare, getOpenPositions);
  app.get('/orders/open/:marketId', AuthMiddleWare, getOpenOrders);
  app.get('/orders/:marketId', AuthMiddleWare, getAllOrders);
  app.get('/fills', AuthMiddleWare, getFills);
  app.get('/depth/:marketId', AuthMiddleWare, getDepth);
  app.get('/oi/:marketId', getOi);
}
