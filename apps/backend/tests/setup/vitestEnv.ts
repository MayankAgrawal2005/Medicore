import 'dotenv/config';
import { assertSafeTestDatabase } from '../../src/config/testDbGuard';

process.env.NODE_ENV = 'test';
const safeUrl = assertSafeTestDatabase(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = safeUrl;
process.env.DIRECT_URL = safeUrl;
