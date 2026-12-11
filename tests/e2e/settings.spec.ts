import { config } from 'dotenv';
import postgres from 'postgres';
import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

config();
const tag = `e2e${Date.now().toString(36)}`;

test.describe('settings: org, teams, people (F1.10)', () => {
  const owner = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });

  test.afterAll(async () => {
    await owner`delete from team_members where team_id in (select id from teams where name like ${tag + '%'}) or user_id in (select id from users where email like ${tag + '%'})`;
    await owner`delete from teams where name like ${tag + '%'}`;
    await owner`delete from user_credentials where user_id in (select id from users where email like ${tag + '%'})`;
    await owner`delete from users where email like ${tag + '%'}`;
    await owner.end();
  });

  test('director creates a team and a person, and both are in the audit log', async ({ page }) => {
    await login(page, DEMO_USERS.director);

    await page.goto('/app/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await page.getByRole('link', { name: /^Teams/ }).click();
    await expect(page).toHaveURL(/\/app\/settings\/teams$/);

    await page.getByRole('button', { name: 'New team' }).first().click();
    await page.getByLabel('Team name').fill(`${tag} Leasing desk`);
    await page.getByRole('group').filter({ hasText: 'Asha Testagent' }).getByLabel('Asha Testagent').check();
    await page.getByLabel('Team lead').selectOption({ label: 'Asha Testagent' });
    await page.getByRole('button', { name: 'Save team' }).click();
    await expect(page.getByText('Team created')).toBeVisible();
    await expect(page.getByRole('heading', { name: `${tag} Leasing desk` })).toBeVisible();

    await page.goto('/app/settings/users');
    await page.getByRole('button', { name: 'Add person' }).click();
    await page.getByLabel('Full name').fill('Playwright Newagent');
    await page.getByLabel('Email').fill(`${tag}@example.com`);
    await page.getByLabel('Mobile').fill('90000 09876');
    await page.getByRole('group').filter({ hasText: `${tag} Leasing desk` }).getByLabel(`${tag} Leasing desk`).check();
    await page.getByRole('button', { name: 'Add person' }).last().click();
    await expect(page.getByTestId('temp-password')).toHaveText(/^[A-Za-z]{8}\d{3}$/);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('textbox', { name: 'Search people' }).fill('Playwright');
    await expect(page.getByRole('cell', { name: /Playwright Newagent/ })).toBeVisible();

    const rows = await owner`
      select a.entity_type, a.action from audit_logs a
      where (a.entity_type = 'teams' and a.entity_id = (select id from teams where name = ${`${tag} Leasing desk`}))
         or (a.entity_type = 'users' and a.entity_id = (select id from users where email = ${`${tag}@example.com`}))
      order by a.created_at`;
    expect(rows.map((r) => `${r.entity_type}:${r.action}`)).toEqual(['teams:create', 'users:create']);
  });

  test('caller cannot open the people settings page', async ({ page }) => {
    await login(page, 'caller1@example.com');
    await page.goto('/app/settings/users');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await expect(page.getByText('You do not have access to this page')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add person' })).toHaveCount(0);
  });

  test('anyone can update their own profile and availability', async ({ page }) => {
    await login(page, DEMO_USERS.agent);
    await page.goto('/app/settings/profile');
    await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
    await page.getByLabel('Mobile').fill('90000 00011');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Profile saved')).toBeVisible();
  });
});
