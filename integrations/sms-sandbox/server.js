const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 8082);
const SERVICE_TOKEN = process.env.SMS_SANDBOX_TOKEN || '';

const messages = [];
const idempotencyMap = new Map();

function timingSafeMatch(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { status: 'ok', service: 'medicore-sms-sandbox' });
  }

  if (!SERVICE_TOKEN || !timingSafeMatch(req.headers['x-internal-service-token'], SERVICE_TOKEN)) {
    return sendJson(res, 401, { error: 'Invalid or missing SMS sandbox token' });
  }

  if (req.headers['x-simulate-failure'] === 'true') {
    return sendJson(res, 503, { error: 'Simulated SMS sandbox failure' });
  }

  if (req.method === 'GET' && url.pathname === '/sms/messages') {
    return sendJson(res, 200, { count: messages.length, messages: messages.slice(-50) });
  }

  if (req.method === 'POST' && url.pathname === '/sms/send') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) req.destroy();
    });
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, { error: 'Malformed JSON' });
      }

      const { recipientId, message, idempotencyKey } = body || {};
      if (!recipientId || !message || String(message).length > 320) {
        return sendJson(res, 400, { error: 'recipientId and message (<=320 chars) required' });
      }

      if (idempotencyKey && idempotencyMap.has(idempotencyKey)) {
        return sendJson(res, 200, idempotencyMap.get(idempotencyKey));
      }

      const record = {
        messageId: `SMS-SIM-${crypto.randomUUID().slice(0, 8)}`,
        recipientId: String(recipientId),
        message: String(message),
        status: 'ACCEPTED',
        acceptedAt: new Date().toISOString()
      };
      messages.push(record);
      if (idempotencyKey) idempotencyMap.set(idempotencyKey, record);

      return sendJson(res, 202, record);
    });
    return;
  }

  return sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MediCore SMS sandbox listening on port ${PORT}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
