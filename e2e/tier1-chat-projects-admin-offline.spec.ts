import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachRuntimeGuards,
  hasNavTab,
  isMobileProject,
  navigateToTab,
  openApp,
  openCommandPalette,
  PERSONAS,
  readIdbSnapshot,
  selectChannelInChat,
  signInApproved,
  signInAsDemo,
  signOut,
  waitForServiceWorkerControl,
} from './helpers/vantage';

test.describe('Tier 1 — F4: Dedicated Chat Workspace', () => {
  test('T1-F4-01: Chat workspace shows seeded channels & adapts layout for desktop split vs mobile drill-in', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');

    await expect(page.getByText(/#?general/i).first()).toBeVisible();
    await expect(page.getByText(/SaaS Products/i).first()).toBeVisible();
    await expect(page.getByText(/AI & Automation/i).first()).toBeVisible();
    await expect(page.getByText(/Learning Squads/i).first()).toBeVisible();

    if (isMobileProject(testInfo)) {
      // Mobile master-detail: tap a channel to drill into full-screen thread with Back button
      await selectChannelInChat(page, testInfo, /general/i);
      await expect(page.getByRole('button', { name: /Back|Channels|Rooms/i }).first()).toBeVisible();
      await expect(page.getByPlaceholder(/Message|Write a message/i).first()).toBeVisible();
    } else {
      // Desktop split: room list and message composer visible simultaneously
      await expect(page.getByPlaceholder(/Message|Write a message/i).first()).toBeVisible();
    }

    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F4-02: Switching channels and sending a message in #general updates thread and persists across reload', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');

    await selectChannelInChat(page, testInfo, /SaaS Products/i);
    await expect(page.getByText(/Welcome to the Vantage Idea Lab/i).first()).toBeVisible();

    await selectChannelInChat(page, testInfo, /general/i);
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await expect(composer).toBeVisible();

    const uniqueMsg = `Hello general from E2E ${Date.now()}`;
    await composer.fill(uniqueMsg);
    await composer.press('Enter');

    await expect(page.getByText(uniqueMsg).first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    await expect(page.getByText(uniqueMsg).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F4-03: Consecutive messages from same author group under one header and show date pill', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.kabir);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('First grouped thought');
    await composer.press('Enter');
    await composer.fill('Second grouped thought');
    await composer.press('Enter');

    await expect(page.getByText('First grouped thought').first()).toBeVisible();
    await expect(page.getByText('Second grouped thought').first()).toBeVisible();
    await expect(page.getByText(/Today/i).first()).toBeVisible();

    // Consecutive messages by Kabir in the thread should share a single author header
    const authorHeadersInThread = page.locator('main').getByText(new RegExp(`^${PERSONAS.kabir.name}$`, 'i'));
    expect(await authorHeadersInThread.count()).toBe(1);
    guard.assertClean();
  });

  test('T1-F4-04: Quote-replying shows preview bar, renders quoted snippet, and links back to original', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);

    const targetBubble = page.getByText(/Welcome to the Vantage Idea Lab/i).first();
    await expect(targetBubble).toBeVisible();
    await targetBubble.hover();

    const replyBtn = page
      .getByRole('button', { name: /Reply|Quote/i })
      .locator('visible=true')
      .first();
    await expect(replyBtn).toBeVisible();
    await replyBtn.click();

    await expect(page.getByText(/Replying to|Welcome to the Vantage Idea Lab/i).first()).toBeVisible();
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('Count me in for design reviews!');
    await composer.press('Enter');

    await expect(page.getByText('Count me in for design reviews!').first()).toBeVisible();
    // Quoted snippet inside the new reply bubble
    const quotedLinks = page.getByText(/Welcome to the Vantage Idea Lab/i);
    expect(await quotedLinks.count()).toBeGreaterThanOrEqual(2);
    guard.assertClean();
  });

  test('T1-F4-05: Toggling emoji reaction pill updates count and persists across reload', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);

    const msg = page.getByText(/Welcome to the Vantage Idea Lab/i).first();
    await msg.hover();

    const reactBtn = page
      .getByRole('button', { name: /👍|React|Add reaction/i })
      .locator('visible=true')
      .first();
    await expect(reactBtn).toBeVisible();
    await reactBtn.click();

    // If a reaction picker popover opens, select 👍
    const thumbOption = page.getByRole('button', { name: /👍/ }).locator('visible=true').first();
    if (await thumbOption.isVisible()) {
      await thumbOption.click();
    }

    await expect(page.getByRole('button', { name: /👍\s*1/ }).first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);
    await expect(page.getByRole('button', { name: /👍\s*1/ }).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F4-06: 1:1 Direct Message is scoped exclusively between sender and recipient', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');

    const newDmBtn = page.getByRole('button', { name: /New DM|Direct Message/i }).locator('visible=true').first();
    await expect(newDmBtn).toBeVisible();
    await newDmBtn.click();

    await page.getByRole('button', { name: new RegExp(PERSONAS.kabir.name, 'i') }).first().click();

    const dmText = `Private DM for Kabir ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(dmText);
    await composer.press('Enter');
    await expect(page.getByText(dmText).first()).toBeVisible();

    // Sign out -> Kabir signs in -> opens DM with Aanya -> sees DM
    await signOut(page);
    await signInAsDemo(page, PERSONAS.kabir.name);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, new RegExp(PERSONAS.aanya.name, 'i'));
    await expect(page.getByText(dmText).first()).toBeVisible();

    // Sign out -> Admin signs in -> must NOT see Aanya<->Kabir 1:1 DM
    await signOut(page);
    await signInAsDemo(page, PERSONAS.admin.name);
    await navigateToTab(page, 'Chat');
    await expect(page.getByText(dmText)).toHaveCount(0);
    guard.assertClean();
  });
});

test.describe('Tier 1 — F5: Projects, Idea Lab & Community Directory', () => {
  test('T1-F5-01: Projects displays seeded projects, phased checklists, and weighted contributions', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');

    await expect(page.getByText('Vantage Pulse Analytics').first()).toBeVisible();
    await expect(page.getByText('Relay Offline Sync').first()).toBeVisible();
    await expect(page.getByText(/81%/).first()).toBeVisible();
    await expect(page.getByText(/100%/).first()).toBeVisible();
    await expect(page.getByText(/Weighted Contribution/i).first()).toBeVisible();
    await expect(page.getByText(/Architecture/i).locator('visible=true').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F5-02: Toggling task updates Vantage Pulse Analytics progress from 81% to 100% live', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');

    const taskBtn = page.getByRole('button', {
      name: /Load-test 100 concurrent WebSocket clients/i,
    });
    await expect(taskBtn).toBeVisible();
    await taskBtn.click();

    await expect(page.getByText(/100% complete/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F5-03: Creating a new project and assigned weighted task persists across reload', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    await page.getByRole('button', { name: /New Project/i }).click();
    await page.getByPlaceholder(/Project title/i).fill('Vantage Mobile Bridge');
    await page.getByPlaceholder(/Short tagline/i).fill('Push & mobile deep links');
    await page.getByRole('button', { name: /Create Project/i }).click();

    await expect(page.getByText('Vantage Mobile Bridge').first()).toBeVisible();
    await page.getByRole('button', { name: /Vantage Mobile Bridge/i }).first().click();

    await page.getByPlaceholder(/Add milestone task/i).fill('Ship push notification worker');
    // Assign explicitly to Aanya Verma
    const assigneeSelect = page.locator('select').filter({ hasText: /Aanya Verma/i }).first();
    await assigneeSelect.selectOption({ label: PERSONAS.aanya.name });
    await page.getByRole('button', { name: /^Add$/i }).click();

    await expect(page.getByText('Ship push notification worker').first()).toBeVisible();
    await expect
      .poll(async () => {
        const snap = await readIdbSnapshot(page);
        return Boolean(snap?.tasks?.some((t: any) => t.title === 'Ship push notification worker'));
      })
      .toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /Vantage Mobile Bridge/i }).first().click();
    await expect(page.getByText('Ship push notification worker').first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F5-04: Idea Pitches supports pitching, upvoting, promoting, and Discuss in Chat', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');

    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();
    await expect(page.getByText('Vantage Client Portal').first()).toBeVisible();

    // Upvote Vantage Client Portal (starts at 2 -> 3)
    const portalIdeaCard = page.locator('main div, main article').filter({ hasText: 'Vantage Client Portal' }).last();
    const upvoteBtn = portalIdeaCard.getByRole('button', { name: /2|Upvote/i }).first();
    await upvoteBtn.click();
    await expect(portalIdeaCard.getByText('3').first()).toBeVisible();

    // Pitch a new idea
    const pitchBtn = page.getByRole('button', { name: /Pitch Idea|New Idea/i }).first();
    if (await pitchBtn.isVisible()) {
      await pitchBtn.click();
    }
    await page.getByPlaceholder(/Idea title/i).fill('Live Schema Visualizer');
    await page.getByPlaceholder(/Problem/i).fill('Hard to inspect Postgres relations quickly.');
    await page.getByPlaceholder(/Solution/i).fill('Interactive ERD canvas inside Vantage.');
    await page.getByRole('button', { name: /Submit Idea|Post Idea|Pitch/i }).last().click();

    await expect(page.getByText('Live Schema Visualizer').first()).toBeVisible();

    // Discuss in Chat
    await page.getByRole('button', { name: /Discuss in Chat/i }).first().click();
    await expect(page.getByPlaceholder(/Message|Write a message/i).first()).toBeVisible();

    // Return to Projects -> Promote Idea
    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();
    await page.getByRole('button', { name: /Promote/i }).first().click();

    await page.getByRole('button', { name: /Active Projects/i }).first().click();
    await expect(page.getByText('Vantage Client Portal').first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F5-05: Community displays Pulse KPIs, Learning Radar, Squads, and approved directory only', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Community');

    await expect(page.getByText(PERSONAS.admin.name).first()).toBeVisible();
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    await expect(page.getByText(PERSONAS.kabir.name).first()).toBeVisible();
    // Pending member Rohan must NOT be listed in approved community directory
    await expect(page.getByText(PERSONAS.rohan.name)).toHaveCount(0);

    await expect(page.getByText(/Learning Radar|Learning Together|Squad/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F5-06: Community skill filtering & search opens MemberProfileModal with Message CTA', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Community');

    const searchInput = page.getByPlaceholder(/Search members|Search skills/i).first();
    await searchInput.fill('Design');
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    await expect(page.getByText(PERSONAS.kabir.name)).toHaveCount(0);

    await page.getByText(PERSONAS.aanya.name).first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Figma').first()).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Message/i })).toBeVisible();
    guard.assertClean();
  });
});

test.describe('Tier 1 — F6: Sole Admin Controls', () => {
  test('T1-F6-01: Only Sole Admin (vantage6174@gmail.com) sees Admin tab with pending badge', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    expect(await hasNavTab(page, 'Admin')).toBe(true);
    await expect(page.getByRole('navigation').getByText('1').locator('visible=true').first()).toBeVisible();

    await signOut(page);
    await signInApproved(page, PERSONAS.aanya);
    expect(await hasNavTab(page, 'Admin')).toBe(false);

    await signOut(page);
    await signInApproved(page, PERSONAS.kabir);
    expect(await hasNavTab(page, 'Admin')).toBe(false);
    guard.assertClean();
  });

  test('T1-F6-02: Admin approves pending Rohan Kulkarni who then lands on Profile Hub', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    await expect(page.getByText(PERSONAS.rohan.name).first()).toBeVisible();
    await page.getByRole('button', { name: /Approve/i }).first().click();

    await expect(page.getByText(/Pending Approval \(0\)/i)).toBeVisible();

    await signOut(page);
    await signInApproved(page, PERSONAS.rohan);
    await expect(page.getByText(PERSONAS.rohan.name).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F6-03: Admin removes approved member via custom confirmation dialog and revokes access', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    const kabirRow = page.getByText(PERSONAS.kabir.email).locator('xpath=ancestor::div[.//button][1]');
    await kabirRow.getByRole('button', { name: /Remove/i }).first().click();

    // Must show a custom confirmation modal (zero native window.confirm)
    const confirmModal = page.getByRole('dialog').first();
    await expect(confirmModal).toBeVisible();
    await confirmModal.getByRole('button', { name: /Confirm|Remove/i }).first().click();

    await expect(page.getByText(/Removed \/ Revoked/i)).toBeVisible();

    await signOut(page);
    await signInAsDemo(page, PERSONAS.kabir.name);
    await expect(page.getByRole('heading', { name: /Access Revoked/i })).toBeVisible();
    guard.assertClean();
  });

  test('T1-F6-04: Admin restores a removed member back to Approved', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    // Remove Aanya via custom confirm, then restore
    const aanyaRow = page.getByText(PERSONAS.aanya.email).locator('xpath=ancestor::div[.//button][1]');
    await aanyaRow.getByRole('button', { name: /Remove/i }).first().click();
    const confirmModal = page.getByRole('dialog').first();
    await expect(confirmModal).toBeVisible();
    await confirmModal.getByRole('button', { name: /Confirm|Remove/i }).first().click();

    await page.getByRole('button', { name: /Restore/i }).first().click();
    await signOut(page);

    await signInApproved(page, PERSONAS.aanya);
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F6-05: Admin can verify completed task in Projects while non-admin has no verify control', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');
    await expect(page.getByRole('button', { name: /^Verify$/i })).toHaveCount(0);

    await signOut(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    const verifyBtn = page.getByRole('button', { name: /^Verify$/i }).first();
    await expect(verifyBtn).toBeVisible();
    await verifyBtn.click();
    await expect(page.getByRole('button', { name: /Verified/i }).first()).toBeVisible();
    guard.assertClean();
  });

  test('T1-F6-06: Admin applies contribution percentage override while non-admin cannot adjust', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');
    await expect(page.getByRole('button', { name: /^Adjust$/i })).toHaveCount(0);

    await signOut(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    await page.getByRole('button', { name: /^Adjust$/i }).first().click();
    const pctInput = page.locator('input[type="number"]').first();
    await pctInput.fill('45');
    await page.getByPlaceholder(/Reason/i).first().fill('Led architecture');
    await page.getByRole('button', { name: /^Save$/i }).first().click();

    await expect(page.getByText('45%').first()).toBeVisible();
    await expect(page.getByText(/Admin Adjusted/i).first()).toBeVisible();
    guard.assertClean();
  });
});

test.describe('Tier 1 — F7: Offline-First IndexedDB, PWA & Responsive Shell', () => {
  test('T1-F7-01: Production preview serves valid manifest.webmanifest and registers Workbox SW', async ({
    page,
    request,
  }) => {
    const guard = attachRuntimeGuards(page);
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Vantage');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons) && manifest.icons.length).toBeGreaterThanOrEqual(2);

    await openApp(page);
    await waitForServiceWorkerControl(page);
    const hasSw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const regs = await navigator.serviceWorker.getRegistrations();
      return regs.length > 0;
    });
    expect(hasSw).toBe(true);
    guard.assertClean();
  });

  test('T1-F7-02: Going offline updates indicator, persists mutations in IndexedDB, and reloads offline', async ({
    page,
    context,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await waitForServiceWorkerControl(page);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);

    await expect(page.getByText(/Offline/i).first()).toBeVisible();

    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    const offlineMsg = `Offline message ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(offlineMsg);
    await composer.press('Enter');
    await expect(page.getByText(offlineMsg).first()).toBeVisible();
    await expect(page.getByText(/Queued offline/i).first()).toBeVisible();

    const snap = await readIdbSnapshot(page);
    expect(snap?.messages?.some((m: any) => m.content === offlineMsg)).toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    await expect(page.getByText(offlineMsg).first()).toBeVisible();
    await context.setOffline(false);
    guard.assertClean();
  });

  test('T1-F7-03: Restoring network returns status to Live/Synced without duplicating offline items', async ({
    page,
    context,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.kabir);
    await waitForServiceWorkerControl(page);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const uniqueMsg = `Sync check ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(uniqueMsg);
    await composer.press('Enter');

    await context.setOffline(false);
    guard.setAllowOfflineNoise(false);

    await expect(page.getByText(/Live|Synced/i).first()).toBeVisible();
    await expect(page.getByText(uniqueMsg)).toHaveCount(1);
    guard.assertClean();
  });

  test('T1-F7-04: Desktop left rail collapses cleanly; Mobile renders 4-tab bottom bar with >=44px targets', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    if (isMobileProject(testInfo)) {
      const coreTabs = ['Profile', 'Chat', 'Projects', 'Community'] as const;
      for (const tab of coreTabs) {
        const btn = page
          .getByRole('navigation')
          .locator('button, a, [role="tab"]')
          .filter({ hasText: new RegExp(`^\\s*${tab}`, 'i') })
          .locator('visible=true')
          .first();
        await expect(btn).toBeVisible();
        const box = await btn.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.y + box!.height).toBeGreaterThan(680);
      }
    } else {
      const rail = page.locator('aside').first();
      await expect(rail).toBeVisible();
      const initialBox = await rail.boundingBox();
      const collapseBtn = page
        .getByRole('button', { name: /Collapse|Expand|Sidebar|Rail/i })
        .locator('visible=true')
        .first();
      await expect(collapseBtn).toBeVisible();
      await collapseBtn.click();
      await page.waitForTimeout(250);
      const collapsedBox = await rail.boundingBox();
      expect(collapsedBox!.width).toBeLessThan(initialBox!.width);

      await navigateToTab(page, 'Projects');
      const afterNavBox = await rail.boundingBox();
      expect(afterNavBox!.width).toBeCloseTo(collapsedBox!.width, 1);
    }

    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T1-F7-05: Global Command Palette opens/closes with shortcut, filters items, and navigates with keyboard', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await openCommandPalette(page, testInfo);
    const input = page.getByPlaceholder(/Search|Jump to|Command/i).locator('visible=true').first();
    await input.fill('Relay Offline Sync');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    await expect(page.getByText('Relay Offline Sync').first()).toBeVisible();

    if (!isMobileProject(testInfo)) {
      const shortcut = process.platform === 'darwin' ? 'Meta+k' : 'Control+k';
      await page.keyboard.press(shortcut);
      await expect(page.getByPlaceholder(/Search|Jump to|Command/i)).toBeVisible();
      await page.keyboard.press(shortcut);
      await expect(page.getByPlaceholder(/Search|Jump to|Command/i)).toHaveCount(0);
    }
    guard.assertClean();
  });

  test('T1-F7-06: Zero horizontal overflow and zero console/page errors across all views', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    await assertNoHorizontalOverflow(page);

    await signInAsDemo(page, PERSONAS.admin.name);
    for (const tab of ['Profile', 'Chat', 'Projects', 'Community', 'Admin'] as const) {
      await navigateToTab(page, tab);
      await assertNoHorizontalOverflow(page);
      if (tab === 'Projects') {
        await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();
        await assertNoHorizontalOverflow(page);
      }
    }
    guard.assertClean();
  });
});
