import { expect, test } from '@playwright/test';
import {
  ADMIN_EMAIL,
  assertNoHorizontalOverflow,
  attachRuntimeGuards,
  checkGlassContrast,
  escapeRegex,
  getThemeState,
  hasNavTab,
  inspectSumiCanvas,
  navigateToTab,
  openApp,
  PERSONAS,
  readIdbDemoSession,
  readIdbSnapshot,
  signInApproved,
  signInAsDemo,
  signOut,
  toggleTheme,
} from './helpers/vantage';

test.describe('Tier 1 — F1: Auth & Member Approval Gate', () => {
  test('T1-F1-01: AuthGate renders branding, sole-admin notice, and all 4 demo personas without overflow', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    await expect(page.getByText(/VANTAGE/i).first()).toBeVisible();
    await expect(page.getByText(/Enter Vantage Portal/i)).toBeVisible();
    await expect(page.getByText(ADMIN_EMAIL).first()).toBeVisible();

    for (const p of Object.values(PERSONAS)) {
      await expect(page.getByRole('button', { name: new RegExp(escapeRegex(p.name), 'i') })).toBeVisible();
    }

    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F1-02: Sole Admin persona signs in and exposes Admin navigation item', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);

    expect(await hasNavTab(page, 'Admin')).toBe(true);
    expect(await hasNavTab(page, 'Profile')).toBe(true);
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F1-03: Approved non-admin persona signs in without seeing Admin navigation tab', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    expect(await hasNavTab(page, 'Profile')).toBe(true);
    expect(await hasNavTab(page, 'Admin')).toBe(false);
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F1-04: Pending persona is blocked at Awaiting Admin Approval gate with Sign out', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    await signInAsDemo(page, PERSONAS.rohan.name);

    await expect(page.getByRole('heading', { name: /Awaiting Admin Approval/i })).toBeVisible();
    await expect(page.getByText(PERSONAS.rohan.email)).toBeVisible();
    await expect(page.getByText(ADMIN_EMAIL)).toBeVisible();
    expect(await hasNavTab(page, 'Profile')).toBe(false);
    expect(await hasNavTab(page, 'Chat')).toBe(false);

    const signOutBtn = page.getByRole('button', { name: /sign out/i });
    await expect(signOutBtn).toBeVisible();
    await signOutBtn.click();
    await expect(page.getByText(/Enter Vantage Portal/i)).toBeVisible();
    guard.assertClean();
  });

  test('T1-F1-05: Sign out clears demo_session in IndexedDB and returns to AuthGate', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await expect.poll(() => readIdbDemoSession(page)).toBe(PERSONAS.aanya.id);

    await signOut(page);
    await expect.poll(() => readIdbDemoSession(page)).toBeNull();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F1-06: Reloading restores authenticated session from IndexedDB without AuthGate flash', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.kabir);
    await expect.poll(() => readIdbDemoSession(page)).toBe(PERSONAS.kabir.id);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(PERSONAS.kabir.name).first()).toBeVisible();
    await expect(page.getByText(/Enter Vantage Portal/i)).toBeHidden();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });
});

test.describe('Tier 1 — F2: Profile-First Entry & Member Hub', () => {
  test('T1-F2-01: Approved member lands directly on their own Profile Hub (not raw form wall)', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    // Profile Hub must be the initial landing view
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    await expect(page.getByText(PERSONAS.aanya.role).first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first(),
    ).toBeVisible();

    // Must not open immediately into a raw editable settings form wall
    await expect(page.getByLabel(/Full Name/i)).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F2-02: Profile Hub displays identity, impact score, availability, bio, links, skills, and past projects', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);

    await expect(page.getByText(PERSONAS.admin.name).first()).toBeVisible();
    await expect(page.getByText(/420/).first()).toBeVisible();
    await expect(page.getByText(/Building/i).first()).toBeVisible();
    await expect(page.getByText(/distributed systems/i).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /GitHub/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Portfolio/i }).first()).toBeVisible();
    await expect(page.getByText('TypeScript').first()).toBeVisible();
    await expect(page.getByText('Rust').first()).toBeVisible();
    await expect(page.getByText('Vantage Core Platform').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F2-03: One-tap Availability capsule toggle updates status and persists across reload', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    const deepFocusBtn = page
      .getByRole('button', { name: /Deep Focus/i })
      .locator('visible=true')
      .first();
    await expect(deepFocusBtn).toBeVisible();
    await deepFocusBtn.click();

    await expect(page.getByText(/Deep Focus/i).first()).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Deep Focus/i).first()).toBeVisible();

    const snap = await readIdbSnapshot(page);
    const aanya = snap?.profiles?.find((p: any) => p.id === PERSONAS.aanya.id);
    expect(aanya?.availability).toBe('Deep Focus');
    guard.assertClean();
  });

  test('T1-F2-04: Profile Hub outward connectors jump directly to Chat or Projects', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    // Click an active/led project connector (e.g. Vantage Pulse Analytics) or chat connector
    const projectConnector = page
      .getByRole('button', { name: /Vantage Pulse Analytics/i })
      .locator('visible=true')
      .first();
    await expect(projectConnector).toBeVisible();
    await projectConnector.click();

    await expect(page.getByText(/Weighted Checklist Progress|Milestone Checklist/i).first()).toBeVisible();

    // Return to Profile and click a Chat conversation connector
    await navigateToTab(page, 'Profile');
    const chatConnector = page
      .getByRole('button', { name: /general|SaaS Products/i })
      .locator('visible=true')
      .first();
    await expect(chatConnector).toBeVisible();
    await chatConnector.click();

    await expect(page.getByPlaceholder(/Message|Write a message/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F2-05: Edit Profile drawer updates name, role, bio, links, and skills immediately', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();

    const nameInput = page.getByLabel(/Full Name/i).first();
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Aanya V. Rao');

    const roleInput = page.getByLabel(/Role Title/i).first();
    await roleInput.fill('Principal Product Designer');

    const bioInput = page.getByLabel(/Bio/i).first();
    await bioInput.fill('Designing ink-wash interfaces and high-craft community tools.');

    const linkedinInput = page.getByLabel(/LinkedIn/i).first();
    if ((await linkedinInput.count()) > 0) {
      await linkedinInput.fill('https://linkedin.com/in/aanyavera');
    }

    // Add expert skill
    const expertSkillInput = page.getByPlaceholder(/Add expert skill|Add skill/i).first();
    await expertSkillInput.fill('Accessibility');
    await expertSkillInput.press('Enter');

    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    await expect(page.getByText('Aanya V. Rao').first()).toBeVisible();
    await expect(page.getByText('Principal Product Designer').first()).toBeVisible();
    await expect(page.getByText('Accessibility').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F2-06: Saved Profile edits persist in IndexedDB and survive page reload', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.kabir);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await page.getByLabel(/Full Name/i).first().fill('Kabir M. Systems');
    await page.getByLabel(/Bio/i).first().fill('Offline-first CRDT architect.');

    const expertSkillInput = page.getByPlaceholder(/Add expert skill|Add skill/i).first();
    await expertSkillInput.fill('CRDTs');
    await expertSkillInput.press('Enter');

    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();
    await expect(page.getByText('Kabir M. Systems').first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Kabir M. Systems').first()).toBeVisible();
    await expect(page.getByText('Offline-first CRDT architect.').first()).toBeVisible();
    await expect(page.getByText('CRDTs').first()).toBeVisible();

    const snap = await readIdbSnapshot(page);
    const kabir = snap?.profiles?.find((p: any) => p.id === PERSONAS.kabir.id);
    expect(kabir?.full_name).toBe('Kabir M. Systems');
    expect(kabir?.expert_skills).toContain('CRDTs');
    guard.assertClean();
  });
});

test.describe('Tier 1 — F3: Dual-Theme Ink & Glass-Art System', () => {
  test('T1-F3-01: First visit defaults to Sumi light mode with data-theme and theme-color', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    const state = await getThemeState(page);
    expect(state.dataTheme).toBe('sumi');
    expect(state.storageTheme === 'sumi' || state.storageTheme === null).toBe(true);
    expect(state.metaThemeColor?.toLowerCase()).toMatch(/^#(f6f9fe|fafbfd)$/);
    guard.assertClean();
  });

  test('T1-F3-02: Sumi light mode renders full-viewport animated blue-ink canvas', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    const { canvas, sample } = await inspectSumiCanvas(page);
    expect(sample.distinctColors).toBeGreaterThan(3);
    expect(sample.hasBlueChannel).toBe(true);

    const frame1 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(450);
    const frame2 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(frame1).not.toBe(frame2);
    guard.assertClean();
  });

  test('T1-F3-03: Theme toggle switches to Obsidian Portal dark mode with Vantage V logo', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    await toggleTheme(page);
    const state = await getThemeState(page);
    expect(state.dataTheme).toBe('portal');
    expect(state.storageTheme).toBe('portal');
    expect(state.metaThemeColor?.toLowerCase()).toMatch(/^#(05060b|06070b)$/);

    const logos = page.getByLabel('Vantage Logo');
    expect(await logos.count()).toBeGreaterThanOrEqual(1);
    await expect(logos.first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F3-04: Selected theme persists across reload and applies pre-paint', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    await toggleTheme(page);
    expect((await getThemeState(page)).dataTheme).toBe('portal');

    await page.reload({ waitUntil: 'domcontentloaded' });
    const immediateTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(immediateTheme).toBe('portal');
    expect((await getThemeState(page)).storageTheme).toBe('portal');
    guard.assertClean();
  });

  test('T1-F3-05: prefers-reduced-motion renders static marbled ink canvas without animation', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);

    const { canvas, sample } = await inspectSumiCanvas(page);
    expect(sample.distinctColors).toBeGreaterThan(3);

    const frame1 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(450);
    const frame2 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(frame1).toBe(frame2);
    guard.assertClean();
  });

  test('T1-F3-06: Frosted glass cards keep >= 0.75 alpha and >= 4.5:1 WCAG AA contrast in both themes', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    const authSumi = await checkGlassContrast(page);
    expect(authSumi.minCardAlpha).toBeGreaterThanOrEqual(0.75);
    expect(authSumi.minRatio).toBeGreaterThanOrEqual(4.5);

    await signInAsDemo(page, PERSONAS.admin.name);
    await expect(page.getByText(PERSONAS.admin.name).first()).toBeVisible();

    for (const tab of ['Profile', 'Chat', 'Projects', 'Community'] as const) {
      await navigateToTab(page, tab);
      const sumiMetrics = await checkGlassContrast(page);
      expect(sumiMetrics.minCardAlpha, `Sumi card alpha on ${tab}`).toBeGreaterThanOrEqual(0.75);
      expect(sumiMetrics.minRatio, `Sumi contrast on ${tab}`).toBeGreaterThanOrEqual(4.5);
    }

    await toggleTheme(page);
    for (const tab of ['Profile', 'Chat', 'Projects', 'Community'] as const) {
      await navigateToTab(page, tab);
      const portalMetrics = await checkGlassContrast(page);
      expect(portalMetrics.minCardAlpha, `Portal card alpha on ${tab}`).toBeGreaterThanOrEqual(0.75);
      expect(portalMetrics.minRatio, `Portal contrast on ${tab}`).toBeGreaterThanOrEqual(4.5);
    }
    guard.assertClean();
  });
});
