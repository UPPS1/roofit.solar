import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('/dev/ui in mock mode', () => {
  test('mock API answers and the scenario switch changes the response', async ({ page }) => {
    await page.goto('/dev/ui?mock=happy');
    await expect(page.getByRole('heading', { name: 'Komponendid' })).toBeVisible();
    await expect(page.getByTestId('mock-toolbar')).toContainText('tavaline');

    await page.getByRole('button', { name: 'Testi API-t' }).click();
    await expect(page.getByTestId('products')).toContainText('NuClick 180');
    await expect(page.getByTestId('addresses')).toContainText('Tamme tn 5');

    await page.goto('/dev/ui?mock=empty');
    await page.getByRole('button', { name: 'Testi API-t' }).click();
    await expect(page.getByTestId('addresses')).toContainText('tulemusi pole');
  });

  test('roof preview links table rows and the plan', async ({ page }) => {
    await page.goto('/dev/ui?mock=happy');
    const row = page.getByRole('row', { name: /F1/ });
    await row.click();
    await expect(row).toHaveAttribute('aria-selected', 'true');
  });

  test('no serious accessibility violations', async ({ page }) => {
    await page.goto('/dev/ui?mock=happy');
    await expect(page.getByRole('heading', { name: 'Komponendid' })).toBeVisible();
    const results = await new AxeBuilder({ page }).exclude('nextjs-portal').analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      serious.flatMap((v) =>
        v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1] ?? ''}`),
      ),
    ).toEqual([]);
  });
});
