import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/patient',
  useParams: () => ({ id: '00000000-0000-0000-0000-000000000000' })
}));
