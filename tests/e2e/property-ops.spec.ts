import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

// M9 lane B: key register, move-out inspection against the move-in with a photo and sign-off, maintenance with the
// owner-approval rule. Needs the demo seed. Every test puts the data back the way it found it.

async function db<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

// 16x16 grey PNG made with sharp.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAHElEQVQokWOoIBEwjGogAjAQowgZjGogBtA+lABjWWgQrlQ/lQAAAABJRU5ErkJggg==',
  'base64',
);

const visible = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });

test.describe('M9 property operations', () => {
  test('front desk checks a key out to an agent, it shows as overdue, then checks it back in', async ({ page }) => {
    const key = await db(async (sql) => {
      const [k] = await sql<{ id: string; tag_number: string }[]>`
        select k.id, k.tag_number from property_keys k join users u on u.id = k.created_by
        where k.status = 'in_office' and k.deleted_at is null and u.email = 'frontdesk@example.com' order by k.tag_number limit 1`;
      return k!;
    });
    try {
      await login(page, 'frontdesk@example.com');
      await page.goto(`/app/keys?q=${key.tag_number}`);
      const row = visible(page, 'key-row').filter({ hasText: key.tag_number }).first();
      await expect(row).toContainText(key.tag_number);
      await row.getByTestId('key-checkout').click();
      await visible(page, 'key-agent').selectOption({ label: 'Asha Testagent' });
      await visible(page, 'key-confirm').click();
      await expect(row.getByTestId('key-status')).toHaveText('Checked out');
      await expect(row).toContainText('Asha Testagent');

      // Pretend it went out 6 hours ago with a 4 hour window.
      await db((sql) => sql`update property_keys set due_back_at = now() - interval '2 hours' where id = ${key.id}`);
      await page.goto('/app/keys?f=overdue');
      const late = visible(page, 'key-row').filter({ hasText: key.tag_number }).first();
      await expect(late.getByTestId('key-status')).toHaveText('Overdue');
      await expect(late).toContainText('late');

      await late.getByTestId('key-checkin').click();
      await expect(page.getByText(`${key.tag_number} is back in the office`)).toBeVisible();
      await page.goto(`/app/keys?q=${key.tag_number}`);
      const back = visible(page, 'key-row').filter({ hasText: key.tag_number }).first();
      await expect(back.getByTestId('key-status')).toHaveText('In office');
      await back.getByTestId('key-history').click();
      const hist = visible(page, 'key-history-list');
      await expect(hist).toContainText('Checked in');
      await expect(hist).toContainText('Checked out to Asha Testagent');
    } finally {
      await db(async (sql) => {
        await sql`delete from key_movements where key_id = ${key.id} and created_at > now() - interval '1 hour'`;
        await sql`delete from notifications where entity_id = ${key.id}`;
        await sql`update property_keys set status = 'in_office', holder_type = 'office', holder_user_id = null, holder_contact_id = null, due_back_at = null where id = ${key.id}`;
      });
    }
  });

  test('move-out inspection compares with the move-in, needs a photo of damage, then both sides sign', async ({ page }) => {
    const lease = await db(async (sql) => {
      const [l] = await sql<{ id: string; code: string; property_id: string }[]>`
        select l.id, l.code, l.property_id from leases l
        where exists (select 1 from inspections i where i.lease_id = l.id and i.kind = 'move_in' and i.completed_at is not null)
          and not exists (select 1 from inspections i where i.lease_id = l.id and i.kind = 'move_out')
        order by l.code limit 1`;
      return l!;
    });
    try {
      await login(page, DEMO_USERS.director);
      await page.goto('/app/inspections?new=1');
      await page.getByLabel('Filter properties').fill(lease.code);
      await visible(page, 'property-picker').selectOption(lease.property_id);
      await page.getByLabel('Move-out').check();
      await visible(page, 'create-inspection').click();
      await expect(page).toHaveURL(/\/app\/inspections\/[0-9a-f-]{36}/);
      await expect(page.getByText('Compared with the move-in')).toBeVisible();

      const first = visible(page, 'item-0');
      await first.getByTestId('cond-damaged').click();
      await first.getByRole('textbox').fill('Deep scratch, needs repainting');
      await expect(visible(page, 'complete-inspection')).toBeDisabled();
      await expect(visible(page, 'comparison')).toContainText('1 items got worse');
      await expect(visible(page, 'suggested-total')).toHaveText('₹2,500');

      await first.getByTestId('photo-0').setInputFiles({ name: 'damage.png', mimeType: 'image/png', buffer: PNG });
      await expect(first.getByRole('img')).toHaveCount(1);
      await expect(visible(page, 'save-state')).toHaveText('Saved');
      await visible(page, 'damages-input').fill('2000');
      await visible(page, 'complete-inspection').click();

      await expect(visible(page, 'agreed-damages')).toHaveText('₹2,000');
      await visible(page, 'sign-tenant').click();
      await expect(visible(page, 'signoff')).toContainText('Tenant signed');
      await visible(page, 'sign-landlord').click();
      await expect(visible(page, 'signoff')).toContainText('Landlord signed');

      const saved = await db((sql) => sql<{ damages_paise: string; media: number }[]>`
        select damages_paise, jsonb_array_length(checklist->0->'mediaIds') as media from inspections where lease_id = ${lease.id} and kind = 'move_out'`);
      expect(Number(saved[0]!.damages_paise)).toBe(2_000_00);
      expect(saved[0]!.media).toBe(1);
    } finally {
      await db(async (sql) => {
        const ids = (await sql`select id, checklist from inspections where lease_id = ${lease.id} and kind = 'move_out'`).map((r) => r.id as string);
        if (ids.length) {
          await sql`delete from media where tags @> array['inspections'] and storage_key like ${'%/inspections/' + ids[0] + '/%'}`;
          await sql`delete from inspections where id = any(${ids}::uuid[])`;
        }
      });
    }
  });

  test('maintenance: an estimate above ₹5,000 waits for the owner, then fix, bill and close', async ({ page }) => {
    const title = `E2E geyser repair ${Date.now()}`;
    try {
      await login(page, DEMO_USERS.director);
      await page.goto('/app/maintenance');
      await visible(page, 'new-request').click();
      await visible(page, 'property-picker').selectOption({ index: 0 });
      await visible(page, 'mr-title').fill(title);
      await visible(page, 'mr-priority').selectOption('urgent');
      await visible(page, 'mr-save').click();

      const sheet = visible(page, 'request-sheet');
      await expect(sheet).toContainText(title);
      await expect(sheet.getByTestId('request-status')).toHaveText('Open');
      await sheet.getByTestId('mr-estimate').fill('18000');
      await sheet.getByTestId('mr-estimate').blur();
      await expect(sheet.getByTestId('owner-approved')).toBeVisible();
      await sheet.getByTestId('to-in_progress').click();
      await expect(page.getByText('Get the owner’s approval first')).toBeVisible();
      await sheet.getByTestId('owner-approved').click();
      await expect(sheet.getByTestId('request-status')).toHaveText('In progress');
      await sheet.getByTestId('to-resolved').click();
      await expect(sheet.getByTestId('request-status')).toHaveText('Resolved');
      await sheet.getByTestId('mr-bill').fill('16500');
      await sheet.getByTestId('mr-bill').blur();
      await expect(sheet.getByTestId('request-history')).toContainText('Final bill ₹16,500');
      await sheet.getByTestId('to-closed').click();
      await expect(sheet.getByTestId('request-status')).toHaveText('Closed');
      await expect(sheet.getByTestId('request-history')).toContainText('Owner approved ₹18,000, work started');
    } finally {
      await db(async (sql) => {
        const ids = (await sql`select id from maintenance_requests where title = ${title}`).map((r) => r.id as string);
        if (ids.length) {
          // Audit rows are append-only, so the request is soft deleted and its history stays.
          await sql`update maintenance_requests set deleted_at = now() where id = any(${ids}::uuid[])`;
        }
      });
    }
  });
});
