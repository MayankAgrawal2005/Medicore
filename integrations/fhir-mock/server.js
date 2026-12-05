const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 8081);
const SERVICE_TOKEN = process.env.FHIR_SERVICE_TOKEN || '';
const ALLOWED_TYPES = new Set(['Patient', 'Appointment', 'Encounter', 'Observation']);

const store = new Map();
const idempotencyCache = new Map();

function timingSafeMatch(a, b) {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/fhir+json' });
  res.end(JSON.stringify(body));
}

function operationOutcome(severity, code, diagnostics) {
  return {
    resourceType: 'OperationOutcome',
    issue: [{ severity, code, diagnostics }]
  };
}

function validateResource(resourceType, payload) {
  if (!payload || typeof payload !== 'object' || payload.resourceType !== resourceType) {
    return `resourceType must be "${resourceType}"`;
  }
  if (!payload.id || typeof payload.id !== 'string') {
    return 'Resource id is required';
  }
  if (resourceType === 'Patient' && (!Array.isArray(payload.name) || payload.name.length === 0)) {
    return 'Patient.name is required';
  }
  if (resourceType === 'Appointment' && (!payload.status || !payload.start || !payload.end)) {
    return 'Appointment.status, start, and end are required';
  }
  if (resourceType === 'Encounter' && (!payload.status || !payload.subject?.reference)) {
    return 'Encounter.status and subject.reference are required';
  }
  if (
    resourceType === 'Observation' &&
    (!payload.status || !payload.code?.coding?.length || !payload.subject?.reference)
  ) {
    return 'Observation.status, code.coding, and subject.reference are required';
  }
  return null;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { status: 'ok', service: 'medicore-fhir-mock' });
  }

  if (!SERVICE_TOKEN || !timingSafeMatch(req.headers['x-internal-service-token'], SERVICE_TOKEN)) {
    return sendJson(
      res,
      401,
      operationOutcome('error', 'login', 'Invalid or missing internal service token')
    );
  }

  if (req.headers['x-simulate-failure'] === 'true') {
    return sendJson(
      res,
      503,
      operationOutcome('error', 'transient', 'Simulated FHIR mock outage')
    );
  }

  const parts = url.pathname.replace(/^\/fhir\/?/, '').split('/').filter(Boolean);
  const resourceType = parts[0];
  const resourceId = parts[1];

  if (!ALLOWED_TYPES.has(resourceType)) {
    return sendJson(
      res,
      400,
      operationOutcome('error', 'not-supported', `Unsupported FHIR resourceType: ${resourceType}`)
    );
  }

  if (req.method === 'GET' && resourceId) {
    const key = `${resourceType}/${resourceId}`;
    if (!store.has(key)) {
      return sendJson(res, 404, operationOutcome('error', 'not-found', `${key} not found`));
    }
    return sendJson(res, 200, store.get(key));
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 256 * 1024) req.destroy();
    });
    req.on('end', () => {
      const idemKey = req.headers['x-idempotency-key'];
      if (idemKey && idempotencyCache.has(idemKey)) {
        const cached = idempotencyCache.get(idemKey);
        return sendJson(res, cached.status, cached.body);
      }

      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, operationOutcome('error', 'invalid', 'Malformed JSON body'));
      }

      const err = validateResource(resourceType, payload);
      if (err) {
        return sendJson(res, 400, operationOutcome('error', 'required', err));
      }

      const id = resourceId || payload.id;
      const saved = { ...payload, id, meta: { lastUpdated: new Date().toISOString() } };
      const key = `${resourceType}/${id}`;
      const status = store.has(key) ? 200 : 201;
      store.set(key, saved);

      if (idemKey) {
        idempotencyCache.set(idemKey, { status, body: saved });
      }
      return sendJson(res, status, saved);
    });
    return;
  }

  return sendJson(res, 405, operationOutcome('error', 'not-supported', 'Method not allowed'));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MediCore FHIR R4 mock listening on port ${PORT}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
