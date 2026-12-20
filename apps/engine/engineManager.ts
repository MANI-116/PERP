import type { EngineResponse } from '@repo/types';
import { MarketManager, UserManager, Engine, rejectOrderResponse } from '@repo/engine-package';
import { LiquidationEngine } from './liquidationEngine';
import { createUser } from './events/createUser';
import { createMarket } from './events/createMarket';
import { deleteOrder } from './events/deleteOrder';
import { getDepth } from './events/getDepth';
import { getOpenInterest } from './events/getOpenInterest';
import { getOpenPositions } from './events/getOpenPositions';
import { rampUser } from './events/rampUser';
import { parseCreateOrderPayload } from './events/createOrder';
import { getEquity } from './events/getEquity';
import { ping } from './events/ping';


const marketManager = MarketManager.create();
const engine = Engine.create();

function getLiquidationEngine() {
  return LiquidationEngine.create();
}






export function engineManager(request: any): EngineResponse | null{
  request.payload = JSON.parse(request.payload);
  console.log('message from the sreams-', request);

  switch (request.type) {
    case 'CREATE_ORDER': {
      console.log('create order is invoked');
      let order;
      try {
        order = parseCreateOrderPayload(request.payload);
      } catch (error) {
        // A malformed qty must not throw out of the engine loop (it would poison replay).
        const p = request.payload ?? {};
        return {
          ...rejectOrderResponse(error instanceof Error ? error.message : 'invalid order', {
            ...p,
            qty: 0n,
            price: 0n,
            leverage: 0n,
          }),
          eventId: engine.getNextEventId().toString(),
        };
      }
      return engine.placeOrder(order);
    }
    case 'CREATE_USER': {
      const { userId } = request.payload;
      const payload = createUser(userId);
      return {
        
        event: 'CREATE_USER',
        eventId: engine.getNextEventId().toString(),
        payload,
      };
    }

   case 'CREATE_MARKET': {
        const payload = createMarket(request.payload);

        return {
          event: 'CREATE_MARKET',
          eventId: engine.getNextEventId().toString(),
          payload,
        };
      }
    case 'RAMP_USER': {
      const { userId, credit } = request.payload;
      const payload = rampUser({ userId, credit: BigInt(credit) });
      return {
        
        event: 'RAMP_USER',
        eventId: engine.getNextEventId().toString(),
        payload,
      };
    }
    case 'DELETE_ORDER': {
      const { orderId, marketId, userId } = request.payload;
      const response = deleteOrder({ orderId, marketId, userId });
      return {
        
        event: 'DELETE_ORDER',
        eventId: engine.getNextEventId().toString(),
        payload: response,
      };
    }

    case 'GET_OPEN_POSITIONS': {
      const { userId } = request.payload;
      const response = getOpenPositions(userId);
      return {
        
        event: 'GET_OPEN_POSITIONS',
        eventId: engine.getNextEventId().toString(),
        payload: response,
      };
    }
    case 'GET_EQUITY': {
      const response = getEquity(request.payload.userId);
      return {
        
        event: 'GET_EQUITY',
        eventId: engine.getNextEventId().toString(),
        payload: response,
      };
    }
    case 'UPDATE_MARKPRICE':
      {
        const { symbol, markPrice } = request.payload;
        const market = marketManager.getMarket(symbol);
        if (market) {
          console.log('starting liquidation engine-', symbol);
          getLiquidationEngine().updateMarkPrice(
            BigInt(markPrice),
            market.marketId
          );
        }
      }
      break;
    case 'GET_DEPTH': {
      const { marketId } = request.payload;
      const response = getDepth(marketId);
      return {
        
        event: 'GET_DEPTH',
        eventId: engine.getNextEventId().toString(),
        payload: response,
      };
    }
    case 'PING':
      return ping();
    case 'GET_OI': {
      const { marketId } = request.payload;
      const response = getOpenInterest(marketId);
      return {
        event: 'GET_OI',
        eventId: engine.getNextEventId().toString(),
        payload: response,
      };
    }
    case 'RESTORE_SNAPSHOT':
      {
        const { snapshot, lastEventId, liquidationCounters } = request.payload;
        // Reset singletons so old state is garbage collected
        Engine.reset();
        MarketManager.reset();
        UserManager.reset();
        LiquidationEngine.reset();

        const restoredEngine = Engine.createFromSnapshot(snapshot);
        if (!restoredEngine) {
          return {
            
            event: 'RESTORE_SNAPSHOT',
            eventId: '0',
            payload: { success: false, error: 'snapshot restoration failed' },
          };
        }

        restoredEngine.setEventId(BigInt(lastEventId));
        restoredEngine.setLiquidationCounters(liquidationCounters);

        // Re-create the liquidation engine instance so it picks up the fresh MarketManager singleton
        LiquidationEngine.create();

        console.log('engine state restored from snapshot');
        return {
          
          event: 'RESTORE_SNAPSHOT',
          eventId: '0',
          payload: { success: true },
        };
      }
      break;
  }
  throw new Error('no request type matched');
}



