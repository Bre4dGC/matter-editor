import { expect, test } from '@playwright/test';

test.describe('Matter Desktop Editor E2E & Responsive Visual Audit', () => {
  test('supports full editing workflow, overlays, themes, monochrome palette, and responsive layouts', async ({
    page,
  }) => {
    page.on('pageerror', (err) => console.error('PAGEERROR:', err));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('CONSOLE ERROR:', msg.text());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // Welcome screen loads
    await expect(page.getByRole('heading', { name: 'Matter' })).toBeVisible();

    // Open demo workspace via Explorer CTA -> Project Overview card appears cleanly
    await page.getByRole('button', { name: 'Open Folder', exact: true }).click();
    await expect(page.getByText('README.md')).toBeVisible();
    const overviewCard = page.getByRole('status', { name: 'Project Overview' });
    await expect(overviewCard).toBeVisible();
    await expect(overviewCard).toContainText('TypeScript');
    await expect(overviewCard).toContainText('main');
    await page.getByRole('button', { name: 'Dismiss project overview' }).click();
    await expect(overviewCard).toHaveCount(0);

    // Expand src folder and open main.ts & Counter.tsx
    await page.getByText('src', { exact: true }).click();
    await page.getByText('main.ts', { exact: true }).click();
    await expect(page.locator('.cm-content')).toContainText('greetEditor');

    await page.getByText('components', { exact: true }).click();
    await expect(page.getByText('Counter.tsx', { exact: true })).toBeVisible();
    await page.getByText('Counter.tsx', { exact: true }).click();
    await expect(page.getByRole('tab', { name: /Counter\.tsx/ })).toBeVisible();
    await expect(page.locator('.cm-content')).toContainText('function Counter');

    // Switch back to main.ts tab
    await page.getByRole('tab', { name: /main\.ts/ }).click();
    await expect(page.locator('.cm-content')).toContainText('greetEditor');

    // Verify StatusBar connected group middle item ('UTF-8') has straight 3px sides instead of pill rounding
    const encodingRadius = await page
      .locator('.m3-connected-group .m3-connected-btn', { hasText: 'UTF-8' })
      .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
    expect(encodingRadius).toBe('3px');

    // Verify TreeView folder collapse & re-expand
    await page.getByRole('treeitem', { name: 'src', exact: true }).click();
    await expect(page.getByRole('treeitem', { name: 'main.ts', exact: true })).toHaveCount(0);
    await page.getByRole('treeitem', { name: 'src', exact: true }).click();
    await expect(page.getByRole('treeitem', { name: 'main.ts', exact: true })).toBeVisible();

    // Open Find panel with Ctrl+F
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+f');
    const findBox = page.getByRole('textbox', { name: 'Find', exact: true });
    await expect(findBox).toBeVisible();
    await findBox.fill('greetEditor');
    await expect(page.locator('.matter-search-panel')).toContainText('2 found');
    await findBox.press('Enter');
    await expect(page.locator('.matter-search-panel')).toContainText('1 of 2');
    await page.keyboard.press('Escape');

    // Open Command Palette & switch to Light theme
    await page.keyboard.press('Control+Shift+p');
    await expect(page.getByRole('dialog', { name: 'Command Palette' })).toBeVisible();
    await page.getByLabel('Search commands').fill('Toggle Light');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Switch back to Dark theme at 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: /Switch to Dark Theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Open Settings view & verify Motion settings, Monochrome theme, and 20px UI font scaling
    await page.getByRole('button', { name: /Settings/i }).first().click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Accent Monochrome' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'monochrome');

    await page.getByRole('button', { name: 'Motion Reduced' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await page.getByRole('button', { name: 'Motion Off' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
    await page.getByRole('button', { name: 'Motion Full' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');

    // Emulate OS reduced-motion preference -> Full setting resolves cleanly to 'reduced'
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Re-open Settings after reload for font-scaling check
    await page.getByRole('button', { name: /Settings/i }).first().click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    const uiFontSlider = page.getByLabel('Interface font size');
    await expect(uiFontSlider).toBeVisible();
    await uiFontSlider.fill('20');
    const headingFontPx = await page
      .getByRole('heading', { name: 'Settings' })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(headingFontPx).toBeGreaterThan(25);
    await uiFontSlider.fill('13');

    // Return to editor and verify persistent CodeMirror view is intact at 1920x1080
    await page.getByRole('button', { name: /Back to Editor/i }).click();
    await expect(page.locator('.cm-content')).toContainText('greetEditor');
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(page.getByRole('tab', { name: /main\.ts/ })).toBeVisible();

    // Open Quick Open / Project Overview via Command Palette to verify post-reload workspace continuity
    await page.keyboard.press('Control+Shift+p');
    await page.getByLabel('Search commands').fill('Show Project Overview');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status', { name: 'Project Overview' })).toBeVisible();
  });
});
