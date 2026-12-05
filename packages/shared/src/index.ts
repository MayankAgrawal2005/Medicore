export const EDUCATIONAL_DISCLAIMER =
  'MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.';

export const USER_ROLES = [
  'PATIENT',
  'RECEPTIONIST',
  'DOCTOR',
  'NURSE',
  'LAB_TECHNICIAN',
  'BILLING_OFFICER',
  'HOSPITAL_ADMIN'
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  };
}
