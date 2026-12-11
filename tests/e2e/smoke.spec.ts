import { expect, test } from '@playwright/test';
import { DEMO_USERS, login } from './fixtures';

test.describe('M1 smoke', () => {
  test('home page loads @mobile', async ({ page }) => {
    const res = await page.goto('/');
    expect(res?.status()).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
  });

  test('/app redirects anonymous users to /login', async ({ page }) => {
    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/);
  });

  test('director can sign in and reach the app shell', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Leads' }).first()).toBeVisible();
  });

  test('Ctrl+K opens the command palette', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByPlaceholder(/command|search/i).first()).toBeVisible();
  });

  test('worker ping reaches the browser over SSE in under 2 s', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    const ms = await page.evaluate(async () => {
      const me = (await (await fetch('/api/realtime/whoami')).json()) as { userId: string };
      return new Promise<number>((resolve, reject) => {
        const es = new EventSource(`/api/realtime?topics=user:${me.userId}`);
        const timer = setTimeout(() => {
          es.close();
          reject(new Error('no toast within 5 s'));
        }, 5000);
        let t0 = 0;
        es.addEventListener('ready', () => {
          t0 = performance.now();
          void fetch('/api/dev/ping', { method: 'POST' });
        });
        es.addEventListener('message', (ev) => {
          const e = JSON.parse((ev as MessageEvent<string>).data) as { event: string };
          if (e.event === 'toast') {
            clearTimeout(timer);
            es.close();
            resolve(performance.now() - t0);
          }
        });
      });
    });
    expect(ms).toBeLessThan(2000);
  });

  // Needs the shell to mount useRealtime(user topic) and show Sonner toasts (lane B wiring).
  test.fixme('background worker ping comes back as a toast in under 2 s', async ({ page }) => {
    await login(page, DEMO_USERS.director);
    // Wait for the shell to open its realtime stream, then ping.
    await page.waitForResponse((r) => r.url().includes('/api/realtime') && r.status() === 200, { timeout: 10_000 });
    const t0 = Date.now();
    const res = await page.request.post('/api/dev/ping');
    expect(res.ok()).toBeTruthy();
    await expect(page.getByText('Worker is running')).toBeVisible({ timeout: 2_000 });
    expect(Date.now() - t0).toBeLessThan(2_000);
  });
});
