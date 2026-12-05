#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const SECRET_PATTERNS = [
  { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
  { name: 'Postgres/Supabase URL with Password', regex: /postgres(?:ql)?:\/\/[^:\s]+:[^@\s]{4,}@(?!127\.0\.0\.1:5433|localhost:5433)[^\s"']+/gi },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'GitHub Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{36,}\b/g },
  { name: 'Generic Secret Assignment', regex: /\b(?:JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL)\s*=\s*(?!\s*$)(?!""|\'\')(?![A-Z0-9_<>]{3,})[^\s#]{16,}/g }
];

const IGNORE_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage', '.venv', 'venv']);
const IGNORE_FILES = new Set(['package-lock.json']);

function isTextFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.gif', '.ico', '.docx', '.pdf', '.woff', '.woff2', '.ttf'].includes(ext)) {
    return false;
  }
  return true;
}

function walkFiles(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, results);
    } else if (entry.isFile() && !IGNORE_FILES.has(entry.name)) {
      const rel = path.relative(ROOT, full).replace(/\\/g, '/');
      if (rel === '.env' || rel.endsWith('/.env') || rel.includes('/.env.')) {
        if (!rel.endsWith('.env.example')) continue;
      }
      if (isTextFile(full)) results.push(full);
    }
  }
  return results;
}

function scanText(text, sourceLabel, findings) {
  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const pattern of SECRET_PATTERNS) {
      pattern.regex.lastIndex = 0;
      if (pattern.regex.test(line)) {
        // Allow explicit synthetic test fixtures and documented placeholders
        if (
          (sourceLabel.includes('tests/') || sourceLabel.startsWith('git:') || sourceLabel.startsWith('docs/')) &&
          (line.includes('medicore_test') ||
            line.includes('db.xyz.supabase.co') ||
            line.includes('127.0.0.1:5432/medicore_prod') ||
            line.includes('db.internal:5432/postgres') ||
            line.includes('aws-0-<region>.pooler.supabase.com') ||
            line.includes('process.env.TEST_DATABASE_URL') ||
            line.includes('test-access-secret-') ||
            line.includes('test-refresh-secret-'))
        ) {
          continue;
        }
        findings.push({
          source: sourceLabel,
          line: idx + 1,
          rule: pattern.name,
          preview: '[REDACTED]'
        });
      }
    }
  });
}

function main() {
  const findings = [];

  // 1. Check tracked .env files
  try {
    const tracked = execSync('git ls-files', { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
    for (const file of tracked) {
      if ((file === '.env' || file.endsWith('/.env') || /\.env\./.test(file)) && !file.endsWith('.env.example')) {
        findings.push({ source: file, line: 0, rule: 'Tracked .env file', preview: '[REDACTED]' });
      }
      if (/\.(pem|key|crt|cer|p12|pfx|dump|backup)$/i.test(file)) {
        findings.push({ source: file, line: 0, rule: 'Tracked sensitive key/backup file', preview: '[REDACTED]' });
      }
    }
  } catch {
    // Git may not have commits yet
  }

  // 2. Scan working tree files (excluding ignored .env files)
  for (const file of walkFiles(ROOT)) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    scanText(content, rel, findings);
  }

  // 3. Scan staged changes if any
  try {
    const stagedDiff = execSync('git diff --cached --unified=0', { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    if (stagedDiff) {
      scanText(stagedDiff, 'git:staged', findings);
    }
  } catch {
    // Ignore if no HEAD/index
  }

  // 4. Scan commit history if HEAD exists
  try {
    execSync('git rev-parse --verify HEAD', { stdio: 'ignore' });
    const history = execSync('git log -p --all -n 50', { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    if (history) {
      scanText(history, 'git:history', findings);
    }
  } catch {
    // No commits yet
  }

  if (findings.length > 0) {
    console.error('SECRET SCAN FAILED! Potential secrets detected:');
    for (const f of findings) {
      console.error(` - ${f.source}:${f.line} [${f.rule}] ${f.preview}`);
    }
    process.exit(1);
  }

  console.log('Secret scan passed: 0 secrets or tracked sensitive files detected.');
}

main();
