import type { Response } from 'express';

export interface SyncEventPayload {
  type: 'connected' | 'clients' | 'sync';
  version: number;
  clients: number;
  entity?: string;
  action?: string;
  timestamp: string;
}

const clients = new Set<Response>();
let syncVersion = 1;
let lastEntity = 'init';
let lastUpdatedAt = new Date().toISOString();

function sendToAll(payload: SyncEventPayload): void {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try {
      res.write(data);
    } catch {
      clients.delete(res);
    }
  }
}

export function registerSyncClient(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-store, no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.add(res);

  sendToAll({
    type: 'connected',
    version: syncVersion,
    clients: clients.size,
    timestamp: new Date().toISOString(),
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
      clients.delete(res);
    }
  }, 20000);

  res.on('close', () => {
    clearInterval(keepAlive);
    clients.delete(res);
    sendToAll({
      type: 'clients',
      version: syncVersion,
      clients: clients.size,
      timestamp: new Date().toISOString(),
    });
  });
}

export function broadcastSync(entity: string, action: string): void {
  syncVersion += 1;
  lastEntity = entity;
  lastUpdatedAt = new Date().toISOString();
  sendToAll({
    type: 'sync',
    version: syncVersion,
    clients: clients.size,
    entity,
    action,
    timestamp: lastUpdatedAt,
  });
}

export function getSyncState() {
  return {
    version: syncVersion,
    connected_devices: clients.size,
    last_entity: lastEntity,
    timestamp: lastUpdatedAt,
  };
}

export function getConnectedClientCount(): number {
  return clients.size;
}
