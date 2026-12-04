import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachRuntimeGuards,
  checkGlassContrast,
  getThemeState,
  isMobileProject,
  navigateToTab,
  openCommandPalette,
  PERSONAS,
  selectChannelInChat,
  signInApproved,
  signInAsDemo,
  signOut,
  toggleTheme,
  waitForServiceWorkerControl,
} from './helpers/vantage';

test.describe('Tier 3 — Pairwise Cross-Feature Combinations', () => {
  test('T3-01 (F2 x F4): Unread message indicator on Profile Hub jumps to Chat with New Messages divider and clears on return', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.kabir);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const unreadMsg = `Unread ping for Aanya ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(unreadMsg);
    await composer.press('Enter');
    await signOut(page);

    await signInApproved(page, PERSONAS.aanya);
    const chatConnector = page
      .getByRole('button', { name: /general/i })
      .locator('visible=true')
      .first();
    await expect(chatConnector).toBeVisible();
    await chatConnector.click();

    await expect(page.getByText(unreadMsg).first()).toBeVisible();
    await expect(page.getByText(/New Messages/i).first()).toBeVisible();

    await navigateToTab(page, 'Profile');
    await expect(page.getByText(/New Messages/i)).toHaveCount(0);
    guard.assertClean();
  });

  test('T3-02 (F5 x F4): Idea Pitch Discuss in Chat -> post message -> promote to Active Project', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();

    await page.getByRole('button', { name: /Discuss in Chat/i }).first().click();
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await expect(composer).toBeVisible();
    await composer.fill('Ready to promote Vantage Client Portal!');
    await composer.press('Enter');

    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();
    await page.getByRole('button', { name: /Promote/i }).first().click();

    await page.getByRole('button', { name: /Active Projects/i }).first().click();
    await expect(page.getByText('Vantage Client Portal').first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-03 (F5 x F2): Community Member Modal -> Message 1:1 DM -> appears on Profile Hub', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Community');

    await page.getByPlaceholder(/Search members|Search skills/i).first().fill('Kabir');
    await page.getByText(PERSONAS.kabir.name).first().click();

    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Message/i }).click();

    const dmMsg = `DM from modal ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(dmMsg);
    await composer.press('Enter');
    await expect(page.getByText(dmMsg).first()).toBeVisible();

    await navigateToTab(page, 'Profile');
    await expect(page.getByText(PERSONAS.kabir.name).first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-04 (F6 x F1): Admin approves pending member -> newly approved member lands on Profile and chats', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');
    await page.getByRole('button', { name: /Approve/i }).first().click();
    await signOut(page);

    await signInApproved(page, PERSONAS.rohan);
    await expect(page.getByText(PERSONAS.rohan.name).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first()).toBeVisible();

    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    const msg = `Happy to be approved! ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(msg);
    await composer.press('Enter');
    await expect(page.getByText(msg).first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-05 (F6 x F5): Admin task verification + contribution override persists across reload', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    await page.getByRole('button', { name: /^Verify$/i }).first().click();
    await expect(page.getByRole('button', { name: /Verified/i }).first()).toBeVisible();

    await page.getByRole('button', { name: /^Adjust$/i }).first().click();
    await page.locator('input[type="number"]').first().fill('60');
    await page.getByRole('button', { name: /^Save$/i }).first().click();

    await expect(page.getByText('60%').first()).toBeVisible();
    await expect(page.getByText(/Admin Adjusted/i).first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Projects');
    await expect(page.getByText('60%').first()).toBeVisible();
    await expect(page.getByText(/Admin Adjusted/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-06 (F3 x F4): Theme toggle inside active Chat thread keeps draft input and WCAG contrast', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);

    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('Draft message across theme toggle');

    await toggleTheme(page);
    expect((await getThemeState(page)).dataTheme).toBe('portal');
    await expect(composer).toHaveValue('Draft message across theme toggle');

    const contrast = await checkGlassContrast(page);
    expect(contrast.minRatio).toBeGreaterThanOrEqual(4.5);
    guard.assertClean();
  });

  test('T3-07 (F7 x F4): Offline quote-reply and reaction survive offline reload and reconnect cleanly', async ({
    page,
    context,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await waitForServiceWorkerControl(page);

    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);

    // React offline
    const firstMsg = page.getByText(/Welcome to the Vantage Idea Lab/i).first();
    await firstMsg.hover();
    const reactBtn = page.getByRole('button', { name: /👍|React|Add reaction/i }).locator('visible=true').first();
    await reactBtn.click();
    const thumb = page.getByRole('button', { name: /👍/ }).locator('visible=true').first();
    if (await thumb.isVisible()) await thumb.click();

    // Quote-reply offline
    await firstMsg.hover();
    await page.getByRole('button', { name: /Reply|Quote/i }).locator('visible=true').first().click();
    const replyText = `Offline quote reply ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(replyText);
    await composer.press('Enter');

    await expect(page.getByText(replyText).first()).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);
    await expect(page.getByText(replyText).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /👍\s*1/ }).first()).toBeVisible();

    await context.setOffline(false);
    guard.setAllowOfflineNoise(false);
    await expect(page.getByText(/Live|Synced/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-08 (F7 x F2 x F3): Command Palette switches theme and navigates to Relay Offline Sync', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await openCommandPalette(page, testInfo);
    const input = page.getByPlaceholder(/Search|Jump to|Command/i).locator('visible=true').first();
    await input.fill('Obsidian Portal');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    expect((await getThemeState(page)).dataTheme).toBe('portal');

    await openCommandPalette(page, testInfo);
    await page
      .getByPlaceholder(/Search|Jump to|Command/i)
      .locator('visible=true')
      .first()
      .fill('Relay Offline Sync');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Relay Offline Sync').first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-09 (F1 x F6 x F4): Removing and restoring member locks access then preserves prior chat messages', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const priorMsg = `Aanya message before removal ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(priorMsg);
    await composer.press('Enter');
    await signOut(page);

    // Admin removes Aanya
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');
    const aanyaRow = page.getByText(PERSONAS.aanya.email).locator('xpath=ancestor::div[.//button][1]');
    await aanyaRow.getByRole('button', { name: /Remove/i }).first().click();
    await page.getByRole('dialog').first().getByRole('button', { name: /Confirm|Remove/i }).first().click();
    await signOut(page);

    // Aanya locked out
    await signInAsDemo(page, PERSONAS.aanya.name);
    await expect(page.getByRole('heading', { name: /Access Revoked/i })).toBeVisible();
    await page.getByRole('button', { name: /sign out/i }).click();

    // Admin restores Aanya
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');
    await page.getByRole('button', { name: /Restore/i }).first().click();
    await signOut(page);

    // Aanya lands on Profile and sees her prior message in #general
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    await expect(page.getByText(priorMsg).first()).toBeVisible();
    guard.assertClean();
  });

  test('T3-10 (F7 x F5): Mobile 375x812 offline project creation + task toggle + bottom bar nav survives reload', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Mobile-specific offline bottom bar scenario');
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await waitForServiceWorkerControl(page);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);

    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /New Project/i }).click();
    await page.getByPlaceholder(/Project title/i).fill('Mobile Field Tool');
    await page.getByRole('button', { name: /Create Project/i }).click();
    await page.getByRole('button', { name: /Mobile Field Tool/i }).first().click();

    await page.getByPlaceholder(/Add milestone task/i).fill('Verify offline mobile sync');
    await page.getByRole('button', { name: /^Add$/i }).click();

    await navigateToTab(page, 'Community');
    await assertNoHorizontalOverflow(page);
    await navigateToTab(page, 'Profile');
    await assertNoHorizontalOverflow(page);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /Mobile Field Tool/i }).first().click();
    await expect(page.getByText('Verify offline mobile sync').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await context.setOffline(false);
    guard.assertClean();
  });
});
