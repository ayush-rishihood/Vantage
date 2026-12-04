import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachRuntimeGuards,
  checkGlassContrast,
  getThemeState,
  inspectSumiCanvas,
  isMobileProject,
  navigateToTab,
  openApp,
  openCommandPalette,
  PERSONAS,
  seed100MembersInIdb,
  selectChannelInChat,
  signInApproved,
  signInAsDemo,
  signOut,
  toggleTheme,
  waitForServiceWorkerControl,
} from './helpers/vantage';

test.describe('Tier 4 — Real-World End-to-End Scenarios', () => {
  test('T4-01: First-Time Member Onboarding -> Admin Approval -> Profile-First Setup -> Community Discovery', async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);

    // 1. Rohan blocked initially
    await openApp(page);
    await signInAsDemo(page, PERSONAS.rohan.name);
    await expect(page.getByRole('heading', { name: /Awaiting Admin Approval/i })).toBeVisible();
    await page.getByRole('button', { name: /sign out/i }).click();

    // 2. Admin approves Rohan
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');
    await page.getByRole('button', { name: /Approve/i }).first().click();
    await signOut(page);

    // 3. Rohan signs in -> Profile-First landing -> sets availability + bio + Docker skill
    await signInApproved(page, PERSONAS.rohan);
    await expect(page.getByText(PERSONAS.rohan.name).first()).toBeVisible();

    await page.getByRole('button', { name: /^Building$/i }).locator('visible=true').first().click();
    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await page.getByLabel(/Bio/i).first().fill('Shipping containerized developer tooling at Vantage.');
    const skillInput = page.getByPlaceholder(/Add expert skill|Add skill/i).first();
    await skillInput.fill('Docker');
    await skillInput.press('Enter');
    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    // 4. Community discovery -> filter Docker -> inspect Aanya
    await navigateToTab(page, 'Community');
    const search = page.getByPlaceholder(/Search members|Search skills/i).first();
    await search.fill('Docker');
    await expect(page.getByText(PERSONAS.rohan.name).first()).toBeVisible();

    await search.fill('');
    await page.getByText(PERSONAS.aanya.name).first().click();
    await expect(page.getByRole('dialog').first().getByText('Figma').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T4-02: End-to-End Product Lifecycle: Idea Pitch -> Chat Brainstorming -> Promotion -> Weighted Tasks -> Admin Verify', async ({
    page,
  }, testInfo) => {
    test.skip(isMobileProject(testInfo), 'Desktop end-to-end product lifecycle scenario');
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);

    // 1. Aanya pitches idea
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();

    const pitchBtn = page.getByRole('button', { name: /Pitch Idea|New Idea/i }).first();
    if (await pitchBtn.isVisible()) await pitchBtn.click();
    await page.getByPlaceholder(/Idea title/i).fill('Vantage Mobile Companion');
    await page.getByPlaceholder(/Problem/i).fill('Members need faster mobile standup alerts.');
    await page.getByPlaceholder(/Solution/i).fill('Lightweight mobile companion with offline queue.');
    await page.getByRole('button', { name: /Submit Idea|Post Idea|Pitch/i }).last().click();

    // 2. Chat brainstorming with quote-reply + reaction
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);
    const seedMsg = page.getByText(/Welcome to the Vantage Idea Lab/i).first();
    await seedMsg.hover();
    await page.getByRole('button', { name: /Reply|Quote/i }).locator('visible=true').first().click();
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('Pitched Vantage Mobile Companion — looking for feedback!');
    await composer.press('Enter');

    await seedMsg.hover();
    const reactBtn = page.getByRole('button', { name: /🚀|React|Add reaction/i }).locator('visible=true').first();
    await reactBtn.click();
    const rocket = page.getByRole('button', { name: /🚀/ }).locator('visible=true').first();
    if (await rocket.isVisible()) await rocket.click();

    // 3. Promote idea -> add 2 weighted tasks -> mark Aanya's task done
    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();
    const ideaCard = page.locator('main div, main article').filter({ hasText: 'Vantage Mobile Companion' }).last();
    await ideaCard.getByRole('button', { name: /Promote/i }).first().click();

    await page.getByRole('button', { name: /Active Projects/i }).first().click();
    await page.getByRole('button', { name: /Vantage Mobile Companion/i }).first().click();

    await page.getByPlaceholder(/Add milestone task/i).fill('Design mobile companion shell');
    await page.locator('select').filter({ hasText: /Wt 5/i }).first().selectOption('5');
    await page.locator('select').filter({ hasText: /Aanya Verma/i }).first().selectOption({ label: PERSONAS.aanya.name });
    await page.getByRole('button', { name: /^Add$/i }).click();

    await page.getByPlaceholder(/Add milestone task/i).fill('Implement offline queue sync');
    await page.locator('select').filter({ hasText: /Wt 3/i }).first().selectOption('3');
    await page.locator('select').filter({ hasText: /Kabir Mehta/i }).first().selectOption({ label: PERSONAS.kabir.name });
    await page.getByRole('button', { name: /^Add$/i }).click();

    await page.getByRole('button', { name: /Design mobile companion shell/i }).click();
    await signOut(page);

    // 4. Admin verifies task & adds contribution note
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /Vantage Mobile Companion/i }).first().click();
    await page.getByRole('button', { name: /^Verify$/i }).first().click();
    await expect(page.getByRole('button', { name: /Verified/i }).first()).toBeVisible();
    guard.assertClean();
  });

  test('T4-03: Mobile Field-Builder Offline-First Session on 375x812', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Mobile 375x812 field-builder scenario');
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);

    await signInApproved(page, PERSONAS.kabir);
    await waitForServiceWorkerControl(page);

    // Switch to Obsidian Portal
    await toggleTheme(page);
    expect((await getThemeState(page)).dataTheme).toBe('portal');

    // Open Chat & drill into AI & Automation
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /AI & Automation/i);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);

    const fieldMsg = `Field update offline ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(fieldMsg);
    await composer.press('Enter');

    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /Load-test 100 concurrent WebSocket clients/i }).click();
    await expect(page.getByText(/100% complete/i).first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    expect((await getThemeState(page)).dataTheme).toBe('portal');
    await navigateToTab(page, 'Projects');
    await expect(page.getByText(/100% complete/i).first()).toBeVisible();
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /AI & Automation/i);
    await expect(page.getByText(fieldMsg).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await context.setOffline(false);
    guard.setAllowOfflineNoise(false);
    await expect(page.getByText(/Live|Synced/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T4-04: Cross-Member Collaboration & 1:1 DM Loop', async ({ page }, testInfo) => {
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);

    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Community');
    await page.getByPlaceholder(/Search members|Search skills/i).first().fill('Supabase');
    await page.getByText(PERSONAS.kabir.name).first().click();
    await page.getByRole('dialog').first().getByRole('button', { name: /Message/i }).click();

    const aanyaDm = `Hey Kabir, pair on Vantage Client Portal? ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(aanyaDm);
    await composer.press('Enter');
    await signOut(page);

    // Kabir signs in -> lands on Profile -> jumps to DM -> replies with quote + 👍
    await signInApproved(page, PERSONAS.kabir);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, new RegExp(PERSONAS.aanya.name, 'i'));
    await expect(page.getByText(aanyaDm).first()).toBeVisible();

    const aanyaBubble = page.getByText(aanyaDm).first();
    await aanyaBubble.hover();
    await page.getByRole('button', { name: /Reply|Quote/i }).locator('visible=true').first().click();
    const kabirReply = `Yes! Starting RLS schema review now. ${Date.now()}`;
    const kComposer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await kComposer.fill(kabirReply);
    await kComposer.press('Enter');
    await signOut(page);

    // Aanya sees Kabir's reply
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, new RegExp(PERSONAS.kabir.name, 'i'));
    await expect(page.getByText(kabirReply).first()).toBeVisible();
    guard.assertClean();
  });

  test('T4-05: 100-Member Community Scale, Command Palette & Sole-Admin Moderation Audit', async ({
    page,
  }, testInfo) => {
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);
    const stats = await seed100MembersInIdb(page);
    expect(stats.total).toBe(100);

    await signInApproved(page, PERSONAS.admin);

    // 1. Community 100-member directory & filter
    await navigateToTab(page, 'Community');
    await expect(page.getByText(/Builder Member/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 2. Command Palette search for member #87
    await openCommandPalette(page, testInfo);
    await page
      .getByPlaceholder(/Search|Jump to|Command/i)
      .locator('visible=true')
      .first()
      .fill(stats.targetMemberName);
    await expect(page.getByText(stats.targetMemberName).first()).toBeVisible();
    await page.keyboard.press('Escape');

    // 3. Admin tab: approve 1 pending, remove 1 approved via custom modal, restore 1
    await navigateToTab(page, 'Admin');
    const adminSearch = page.getByPlaceholder(/Search members|Filter/i).first();
    await adminSearch.fill(stats.targetPendingName);
    await page.getByRole('button', { name: /^Approve$/i }).first().click();

    await adminSearch.fill(PERSONAS.aanya.name);
    await page.getByRole('button', { name: /^Remove$/i }).first().click();
    await page.getByRole('dialog').first().getByRole('button', { name: /Confirm|Remove/i }).first().click();

    await adminSearch.fill(PERSONAS.aanya.name);
    await page.getByRole('button', { name: /^Restore$/i }).first().click();

    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T4-06: Full Dual-Theme Visual, Contrast, Reduced-Motion & Accessibility Walkthrough', async ({
    page,
  }, testInfo) => {
    test.setTimeout(45_000);
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    // Sumi canvas animated check
    const { canvas } = await inspectSumiCanvas(page);
    const f1 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(400);
    const f2 = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(f1).not.toBe(f2);

    await signInAsDemo(page, PERSONAS.admin.name);
    const tabs = ['Profile', 'Chat', 'Projects', 'Community', 'Admin'] as const;

    // Walk all tabs in Sumi
    for (const tab of tabs) {
      await navigateToTab(page, tab);
      await assertNoHorizontalOverflow(page);
      const c = await checkGlassContrast(page);
      expect(c.minRatio, `Sumi contrast on ${tab}`).toBeGreaterThanOrEqual(4.5);
    }

    // Switch to Obsidian Portal & walk all tabs
    await toggleTheme(page);
    expect((await getThemeState(page)).dataTheme).toBe('portal');
    await expect(page.getByLabel('Vantage Logo').first()).toBeVisible();

    for (const tab of tabs) {
      await navigateToTab(page, tab);
      await assertNoHorizontalOverflow(page);
      const c = await checkGlassContrast(page);
      expect(c.minRatio, `Portal contrast on ${tab}`).toBeGreaterThanOrEqual(4.5);
    }

    // Check Edit Profile drawer & Command Palette overflow
    await navigateToTab(page, 'Profile');
    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await assertNoHorizontalOverflow(page);
    await page.getByRole('button', { name: /Cancel|Close/i }).first().click();

    await openCommandPalette(page, testInfo);
    await assertNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');

    // Reduced-motion check in Sumi
    await toggleTheme(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const { canvas: staticCanvas } = await inspectSumiCanvas(page);
    const r1 = await staticCanvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(400);
    const r2 = await staticCanvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(r1).toBe(r2);
    guard.assertClean();
  });
});
