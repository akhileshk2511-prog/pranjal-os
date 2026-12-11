import { expect, type Page } from '@playwright/test';

export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Pranjal@2026';
export const DEMO_USERS = {
  director: process.env.E2E_DIRECTOR_EMAIL ?? 'meghna@example.com',
  manager: 'manager@example.com',
  agent: 'asha@example.com',
} as const;

export async function login(page: Page, email: string, password = DEMO_PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/app(\/|$|\?)/);
}
