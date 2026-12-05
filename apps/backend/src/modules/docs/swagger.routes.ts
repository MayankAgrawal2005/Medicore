import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse as parseYaml } from 'yaml';

function resolveOpenApiSpecPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'docs/api/openapi.yaml'),
    path.resolve(process.cwd(), '../../docs/api/openapi.yaml'),
    path.resolve(__dirname, '../../../../docs/api/openapi.yaml')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function createSwaggerRouter(): Router {
  const router = Router();
  const specPath = resolveOpenApiSpecPath();

  if (!specPath) {
    router.get('/', (_req, res) => {
      res.status(404).json({ success: false, error: { code: 'OPENAPI_MISSING', message: 'OpenAPI specification not found' } });
    });
    return router;
  }

  const rawYaml = fs.readFileSync(specPath, 'utf8');
  const openApiDoc = parseYaml(rawYaml) as Record<string, unknown>;

  router.get('/openapi.json', (_req, res) => {
    res.json(openApiDoc);
  });

  router.use('/', swaggerUi.serve, swaggerUi.setup(openApiDoc, {
    customSiteTitle: 'MediCore API Documentation (Educational Simulation)'
  }));

  return router;
}
