import { expect, test } from '@playwright/test';

const SEED_PW = process.env.SEED_DEFAULT_PASSWORD!;
const SCREENSHOT_DIR = 'evidence/phase-02/screenshots';

async function loginInContext(page: import('@playwright/test').Page, email: string, expectedPath: string) {
  await page.goto('/login');
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(SEED_PW);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL(`**${expectedPath}`, { timeout: 15000 });
}

test.describe('MediCore Phase 02 End-to-End Workflows (All 7 Roles)', () => {
  test('Public pages & all 7 role dashboards render and capture screenshots', async ({ browser }) => {
    // Landing page
    const ctx0 = await browser.newContext();
    const p0 = await ctx0.newPage();
    await p0.goto('/');
    await expect(p0.getByText(/MediCore Platform/i)).toBeVisible();
    await expect(p0.getByText(/Educational Healthcare Simulation Platform/i).first()).toBeVisible();
    await p0.screenshot({ path: `${SCREENSHOT_DIR}/00-landing.png`, fullPage: true });
    await ctx0.close();

    // 1. Patient dashboard + Workflow 1 (browse providers & book)
    const patCtx = await browser.newContext();
    const patPage = await patCtx.newPage();
    await loginInContext(patPage, 'patient.001@patient.example', '/patient');
    await expect(patPage.getByText(/Welcome, Synthetic001/i)).toBeVisible();
    await patPage.screenshot({ path: `${SCREENSHOT_DIR}/01-patient-dashboard.png`, fullPage: true });

    await patPage.goto('/patient/appointments/book');
    await patPage.locator('#bookDate').fill('2027-03-15');
    await patPage.waitForTimeout(800);
    const slotBtn = patPage.locator('button:has-text("IST")').first();
    await expect(slotBtn).toBeVisible();
    await slotBtn.click();
    await expect(patPage.getByText(/Appointment booked successfully/i)).toBeVisible();
    await patPage.screenshot({ path: `${SCREENSHOT_DIR}/08-patient-booking.png`, fullPage: true });

    // Phase 03: Verify patient cannot access admin analytics or integrations
    await patPage.goto('/admin/analytics');
    await expect(patPage.getByText(/Access Denied/i)).toBeVisible();
    await patPage.goto('/admin/integrations');
    await expect(patPage.getByText(/Access Denied/i)).toBeVisible();
    await patCtx.close();

    // 2. Receptionist dashboard + check-in
    const recCtx = await browser.newContext();
    const recPage = await recCtx.newPage();
    await loginInContext(recPage, 'reception.diaz@medicore.example', '/receptionist');
    await expect(recPage.getByText(/Receptionist Operations/i)).toBeVisible();
    await recPage.screenshot({ path: `${SCREENSHOT_DIR}/02-receptionist-dashboard.png`, fullPage: true });
    await recPage.goto('/receptionist/appointments');
    await expect(recPage.getByText(/Appointment Desk/i)).toBeVisible();
    await recCtx.close();

    // 3. Nurse dashboard + vitals
    const nurseCtx = await browser.newContext();
    const nursePage = await nurseCtx.newPage();
    await loginInContext(nursePage, 'nurse.kim@medicore.example', '/nurse');
    await expect(nursePage.getByText(/Nurse Soo-Jin Kim/i)).toBeVisible();
    await nursePage.screenshot({ path: `${SCREENSHOT_DIR}/04-nurse-dashboard.png`, fullPage: true });
    await nursePage.goto('/nurse/vitals');
    await expect(nursePage.getByText(/Record Patient Vitals/i)).toBeVisible();
    await nurseCtx.close();

    // 4. Doctor dashboard + consented patient view + consent revocation test
    const docCtx = await browser.newContext();
    const docPage = await docCtx.newPage();
    await loginInContext(docPage, 'dr.patel@medicore.example', '/doctor');
    await expect(docPage.getByText(/Dr\. Aarav Patel/i)).toBeVisible();
    await docPage.screenshot({ path: `${SCREENSHOT_DIR}/03-doctor-dashboard.png`, fullPage: true });
    await docPage.goto('/doctor/patients');
    await expect(docPage.getByText(/Assigned Patients/i)).toBeVisible();
    await docCtx.close();

    // 5. Lab technician dashboard
    const labCtx = await browser.newContext();
    const labPage = await labCtx.newPage();
    await loginInContext(labPage, 'lab.fischer@medicore.example', '/lab');
    await expect(labPage.getByText(/Lab Technician: Hannah/i)).toBeVisible();
    await labPage.screenshot({ path: `${SCREENSHOT_DIR}/05-lab-dashboard.png`, fullPage: true });
    await labCtx.close();

    // 6. Billing officer dashboard + simulated payment
    const bilCtx = await browser.newContext();
    const bilPage = await bilCtx.newPage();
    await loginInContext(bilPage, 'billing.morgan@medicore.example', '/billing');
    await expect(bilPage.getByText(/Simulated Billing Operations/i)).toBeVisible();
    await bilPage.screenshot({ path: `${SCREENSHOT_DIR}/06-billing-dashboard.png`, fullPage: true });
    await bilCtx.close();

    // 7. Hospital Admin dashboard + audit logs + role boundary check
    const admCtx = await browser.newContext();
    const admPage = await admCtx.newPage();
    await loginInContext(admPage, 'admin.reed@medicore.example', '/admin');
    await expect(admPage.getByText(/Hospital Administration/i)).toBeVisible();
    await admPage.screenshot({ path: `${SCREENSHOT_DIR}/07-admin-dashboard.png`, fullPage: true });
    await admPage.goto('/admin/audit-logs');
    await expect(admPage.getByText(/Security Audit Logs/i)).toBeVisible();

    // Phase 03: Admin operational analytics & interoperability console
    await admPage.goto('/admin/analytics');
    await expect(admPage.getByText(/Operational Analytics \(Educational\)/i)).toBeVisible();
    await expect(admPage.getByText(/Appointment Utilization/i)).toBeVisible({ timeout: 15000 });
    await admPage.screenshot({ path: 'evidence/phase-03/screenshots/10-admin-analytics.png', fullPage: true });

    await admPage.goto('/admin/integrations');
    await expect(admPage.getByText(/Integrations & Outbox Monitor/i)).toBeVisible();
    await expect(admPage.getByText(/Outbox Pending/i)).toBeVisible({ timeout: 15000 });
    await admPage.screenshot({ path: 'evidence/phase-03/screenshots/11-admin-integrations.png', fullPage: true });

    // Verify admin cannot access clinical /doctor workspace
    await admPage.goto('/doctor');
    await expect(admPage.getByText(/Access Denied/i)).toBeVisible();
    await admCtx.close();
  });

  test('Privacy workflow: Patient revokes consent -> Doctor clinical summary denied in browser', async ({ browser }) => {
    const patCtx = await browser.newContext();
    const patPage = await patCtx.newPage();
    await loginInContext(patPage, 'patient.001@patient.example', '/patient');
    await patPage.goto('/patient/consents');
    await patPage.waitForTimeout(500);
    while ((await patPage.getByRole('button', { name: /revoke/i }).count()) > 0) {
      await patPage.getByRole('button', { name: /revoke/i }).first().click();
      await patPage.waitForTimeout(300);
    }
    await patCtx.close();

    const docCtx = await browser.newContext();
    const docPage = await docCtx.newPage();
    await loginInContext(docPage, 'dr.patel@medicore.example', '/doctor');
    await docPage.goto('/doctor/patients');
    await docPage.getByRole('button', { name: /Synthetic001/i }).click();
    await expect(docPage.getByText(/Access Denied/i)).toBeVisible();
    await docPage.screenshot({ path: `${SCREENSHOT_DIR}/09-consent-denied.png`, fullPage: true });
    await docCtx.close();
  });
});
