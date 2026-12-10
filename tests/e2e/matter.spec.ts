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

    // Open Bottom Panel -> Terminal tab -> start 2 sessions, run command, resize & close cleanly
    await page.getByRole('button', { name: /Toggle Bottom Panel/i }).click();
    await page.getByRole('button', { name: 'Terminal', exact: true }).click();
    await expect(page.getByText('Interactive Terminal')).toBeVisible();
    await page.getByRole('button', { name: /New Terminal/i }).click();
    await expect(page.getByRole('tab', { name: /Windows PowerShell 1/i })).toBeVisible();

    const termHost = page.getByTestId('matter-terminal-host');
    await expect(termHost).toContainText('PS /workspace/matter-demo>');
    await termHost.click();
    await page.keyboard.type('echo e2e-terminal-ready', { delay: 10 });
    await page.keyboard.press('Enter');
    await expect(termHost).toContainText('e2e-terminal-ready');

    // Launch 2nd independent terminal session
    await page.getByRole('button', { name: 'New Terminal Session' }).click();
    await expect(page.getByRole('tab', { name: /Windows PowerShell 2/i })).toBeVisible();
    await page.getByRole('button', { name: 'Close Windows PowerShell 2' }).click();
    await expect(page.getByRole('tab', { name: /Windows PowerShell 2/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close Windows PowerShell 1' }).click();
    await expect(page.getByText('Interactive Terminal')).toBeVisible();

    // Close Bottom Panel and exercise Phase 3 Project Task Manager
    await page.getByRole('button', { name: 'Close Bottom Panel' }).click();
    await page.getByRole('button', { name: 'Tasks', exact: true }).click();
    await expect(page.getByText('No project tasks yet')).toBeVisible();

    const quickAdd = page.getByTestId('task-quick-add-input');
    await quickAdd.fill('Verify keyboard navigation');
    await quickAdd.press('Enter');
    await expect(page.getByText('Verify keyboard navigation')).toBeVisible();

    // Edit task details, add tag, link README.md, and open linked file
    await page.getByText('Verify keyboard navigation').click();
    const detailPanel = page.getByTestId('task-detail-panel');
    await expect(detailPanel).toBeVisible();
    await detailPanel.getByRole('button', { name: 'Active', exact: true }).click();
    await detailPanel.getByRole('button', { name: 'High', exact: true }).click();
    await detailPanel.getByPlaceholder('Add tag...').fill('a11y');
    await detailPanel.getByPlaceholder('Add tag...').press('Enter');
    await detailPanel.getByLabel('Linked project file').selectOption('README.md');
    await detailPanel.getByRole('button', { name: /README\.md/i }).click();
    await expect(page.getByRole('tab', { name: /README\.md/ })).toBeVisible();

    // Exercise Phase 4 Canvas Drawing Board
    await page.getByRole('button', { name: 'Canvas', exact: true }).click();
    await expect(page.getByText('No diagram boards yet')).toBeVisible();
    await page.getByTestId('board-new-name-input').fill('Architecture');
    await page.getByTestId('board-new-name-input').press('Enter');

    const boardCanvas = page.getByTestId('matter-board-canvas');
    await expect(boardCanvas).toBeVisible();
    await expect(page.getByRole('tab', { name: /architecture\.matter-board\.json/i })).toBeVisible();

    const box = await boardCanvas.boundingBox();
    if (!box) throw new Error('Expected board canvas bounding box');
    await page.getByRole('button', { name: 'Rectangle (R)' }).click();
    await page.mouse.move(box.x + 80, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + 150, { steps: 5 });
    await page.mouse.up();

    // Edit text & switch tabs to verify CodeMirror remains intact
    await page.getByRole('button', { name: 'Edit Text' }).click();
    const shapeInput = page.getByLabel('Edit shape text');
    await shapeInput.fill('Client App');
    await shapeInput.press('Control+Enter');
    await expect(boardCanvas).toContainText('Client App');

    // Export Popover visible & switch back to README.md
    await page.getByRole('button', { name: 'Export Diagram' }).click();
    await expect(page.getByRole('button', { name: 'Export PNG (2x)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export SVG' })).toBeVisible();
    await page.getByRole('tab', { name: /README\.md/ }).click();
    await expect(page.locator('.cm-content')).toContainText('Matter Demo Workspace');
  });
});
