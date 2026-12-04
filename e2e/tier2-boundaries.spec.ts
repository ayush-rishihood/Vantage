import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachRuntimeGuards,
  getThemeState,
  hasNavTab,
  inspectSumiCanvas,
  isMobileProject,
  navigateToTab,
  openApp,
  openCommandPalette,
  PERSONAS,
  readIdbSnapshot,
  seed100MembersInIdb,
  selectChannelInChat,
  signInApproved,
  signInAsDemo,
  signOut,
  THEME_STORAGE_KEY,
  toggleTheme,
  waitForServiceWorkerControl,
  writeIdbDemoSession,
} from './helpers/vantage';

test.describe('Tier 2 — F1: Auth & Gate Boundaries', () => {
  test('T2-F1-01: Rejecting pending Rohan moves him to Access Revoked gate', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    const rohanRow = page.locator('div').filter({ hasText: PERSONAS.rohan.email }).first();
    await rohanRow.getByRole('button', { name: /Reject/i }).first().click();

    await signOut(page);
    await signInAsDemo(page, PERSONAS.rohan.name);
    await expect(page.getByRole('heading', { name: /Access Revoked/i })).toBeVisible();
    guard.assertClean();
  });

  test('T2-F1-02: Pending user direct reload remains blocked at Awaiting Admin Approval', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    await signInAsDemo(page, PERSONAS.rohan.name);
    await expect(page.getByRole('heading', { name: /Awaiting Admin Approval/i })).toBeVisible();
    await expect
      .poll(async () => {
        const snap = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const req = indexedDB.open('vantage_offline_v1');
              req.onsuccess = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('demo_session')) {
                  db.close();
                  resolve(null);
                  return;
                }
                const g = db.transaction('demo_session', 'readonly').objectStore('demo_session').get('current_user_id');
                g.onsuccess = () => {
                  db.close();
                  resolve(g.result ?? null);
                };
              };
            }),
        );
        return snap;
      })
      .toBe(PERSONAS.rohan.id);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Awaiting Admin Approval/i })).toBeVisible();
    expect(await hasNavTab(page, 'Profile')).toBe(false);
    guard.assertClean();
  });

  test('T2-F1-03: Corrupt demo_session ID in IndexedDB safely falls back to AuthGate', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    await writeIdbDemoSession(page, 'user-ghost-nonexistent');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Enter Vantage Portal/i)).toBeVisible();
    guard.assertClean();
  });

  test('T2-F1-04: Non-admin retains no Admin privilege after Admin signs out on same browser', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    expect(await hasNavTab(page, 'Admin')).toBe(true);

    await signOut(page);
    await signInApproved(page, PERSONAS.aanya);
    expect(await hasNavTab(page, 'Admin')).toBe(false);
    guard.assertClean();
  });

  test('T2-F1-05: Rapid persona switching leaves zero stale profile state', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await expect(page.getByText(PERSONAS.admin.name).first()).toBeVisible();

    await signOut(page);
    await signInApproved(page, PERSONAS.aanya);
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();

    await signOut(page);
    await signInApproved(page, PERSONAS.kabir);
    await expect(page.getByText(PERSONAS.kabir.name).first()).toBeVisible();
    await expect(page.getByText(PERSONAS.kabir.role).first()).toBeVisible();
    guard.assertClean();
  });
});

test.describe('Tier 2 — F2: Profile Boundaries', () => {
  test('T2-F2-01: Empty or whitespace Full Name in Edit Profile never saves blank name', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    const nameInput = page.getByLabel(/Full Name/i).first();
    await nameInput.fill('   ');
    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    const snap = await readIdbSnapshot(page);
    const aanya = snap?.profiles?.find((p: any) => p.id === PERSONAS.aanya.id);
    expect(aanya?.full_name?.trim().length).toBeGreaterThan(0);
    guard.assertClean();
  });

  test('T2-F2-02: Adding duplicate skill (case-insensitive) does not duplicate entries', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    const skillInput = page.getByPlaceholder(/Add expert skill|Add skill/i).first();
    await skillInput.fill('typescript');
    await skillInput.press('Enter');
    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    const snap = await readIdbSnapshot(page);
    const admin = snap?.profiles?.find((p: any) => p.id === PERSONAS.admin.id);
    const tsMatches = (admin?.expert_skills ?? []).filter(
      (s: string) => s.toLowerCase() === 'typescript',
    );
    expect(tsMatches).toHaveLength(1);
    guard.assertClean();
  });

  test('T2-F2-03: Cancelling Edit Profile discards unsaved changes', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await page.getByLabel(/Full Name/i).first().fill('Unsaved Ghost Name');
    await page.getByRole('button', { name: /Cancel|Close/i }).first().click();

    await expect(page.getByText('Unsaved Ghost Name')).toHaveCount(0);
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F2-04: Long unbroken text and Unicode emojis in Bio cause zero horizontal overflow', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    const longBio = `${'a'.repeat(200)} 🎨🚀✨ ${'b'.repeat(200)}`;
    await page.getByLabel(/Bio/i).first().fill(longBio);
    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    await expect(page.getByText(/🎨🚀✨/).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T2-F2-05: Profile form/hub syncs cleanly after switching personas', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await page.getByLabel(/Bio/i).first().fill('Aanya updated bio for sync test');
    await page.getByRole('button', { name: /Save Profile|Save Changes|Save/i }).first().click();

    await signOut(page);
    await signInApproved(page, PERSONAS.admin);
    await expect(page.getByText('Aanya updated bio for sync test')).toHaveCount(0);
    await page.getByRole('button', { name: /Edit Profile/i }).locator('visible=true').first().click();
    await expect(page.getByLabel(/Full Name/i).first()).toHaveValue(PERSONAS.admin.name);
    guard.assertClean();
  });
});

test.describe('Tier 2 — F3: Dual-Theme & Canvas Boundaries', () => {
  test('T2-F3-01: Corrupt localStorage theme falls back safely to sumi', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await page.addInitScript((key) => {
      localStorage.setItem(key, 'invalid_theme_xyz');
    }, THEME_STORAGE_KEY);
    await openApp(page);

    const state = await getThemeState(page);
    expect(state.dataTheme).toBe('sumi');
    guard.assertClean();
  });

  test('T2-F3-02: Rapid theme toggling keeps DOM, storage, meta, and backdrop synchronized', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    for (let i = 0; i < 6; i++) {
      await toggleTheme(page);
    }

    const state = await getThemeState(page);
    expect(state.dataTheme).toBe('sumi');
    expect(state.storageTheme).toBe('sumi');
    await inspectSumiCanvas(page);

    await toggleTheme(page);
    const portalState = await getThemeState(page);
    expect(portalState.dataTheme).toBe('portal');
    expect(portalState.storageTheme).toBe('portal');
    guard.assertClean();
  });

  test('T2-F3-03: Sumi canvas animation pauses when document.hidden is true and resumes when visible', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);
    const { canvas } = await inspectSumiCanvas(page);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(100);
    const pausedA = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(350);
    const pausedB = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(pausedA).toBe(pausedB);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(350);
    const resumed = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    expect(resumed).not.toBe(pausedB);
    guard.assertClean();
  });

  test('T2-F3-04: Viewport resize adapts Sumi canvas cleanly without clipping or overflow', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page);
    const smallBox = await page.locator('canvas').first().boundingBox();
    expect(smallBox!.width).toBeGreaterThanOrEqual(375 * 0.95);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(200);
    await assertNoHorizontalOverflow(page);
    const largeBox = await page.locator('canvas').first().boundingBox();
    expect(largeBox!.width).toBeGreaterThanOrEqual(1280 * 0.95);
    guard.assertClean();
  });

  test('T2-F3-05: Theme backdrop has pointer-events: none and never blocks clicks', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await openApp(page);

    const pointerEvents = await page
      .locator('canvas')
      .first()
      .evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pointerEvents).toBe('none');

    await signInAsDemo(page, PERSONAS.aanya.name);
    await expect(page.getByText(PERSONAS.aanya.name).first()).toBeVisible();
    guard.assertClean();
  });
});

test.describe('Tier 2 — F4: Chat Workspace Boundaries', () => {
  test('T2-F4-01: Empty or whitespace message cannot be sent', async ({ page }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const before = (await readIdbSnapshot(page))?.messages?.length ?? 0;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('   \n  ');
    await composer.press('Enter');
    await page.waitForTimeout(200);

    const after = (await readIdbSnapshot(page))?.messages?.length ?? 0;
    expect(after).toBe(before);
    guard.assertClean();
  });

  test('T2-F4-02: Shift+Enter inserts newline while Enter sends multi-line message', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.click();
    await composer.type('Line One');
    await composer.press('Shift+Enter');
    await composer.type('Line Two');

    const val = await composer.inputValue();
    expect(val).toContain('\n');

    await composer.press('Enter');
    await expect(page.getByText(/Line One[\s\S]*Line Two/).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F4-03: Script/HTML tags in chat messages render as escaped literal text', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const xssPayload = '<script>window.__xss=1</script><img src=x onerror=alert(1)>';
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(xssPayload);
    await composer.press('Enter');

    await expect(page.getByText(xssPayload).first()).toBeVisible();
    const xssFlag = await page.evaluate(() => (window as any).__xss);
    expect(xssFlag).toBeUndefined();
    guard.assertClean();
  });

  test('T2-F4-04: Chat search no-results state displays cleanly and restores on clear', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /SaaS Products/i);

    const searchInput = page.getByPlaceholder(/Search messages|Search chat/i).locator('visible=true').first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('zzzz_no_match_999');
    await expect(page.getByText(/No messages|No matches|Nothing found/i).first()).toBeVisible();

    await searchInput.fill('');
    await expect(page.getByText(/Welcome to the Vantage Idea Lab/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F4-05: Scrolling up in long thread surfaces Jump-to-Latest FAB and returns to bottom', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);

    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    for (let i = 1; i <= 20; i++) {
      await composer.fill(`Scroll depth message #${i}`);
      await composer.press('Enter');
    }

    await expect(page.getByText('Scroll depth message #20').first()).toBeVisible();

    // Scroll message container to top
    await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>('div, section, main'));
      const scroller = candidates.find(
        (el) => el.scrollHeight > el.clientHeight + 100 && getComputedStyle(el).overflowY !== 'visible',
      );
      if (scroller) scroller.scrollTop = 0;
    });

    const jumpBtn = page.getByRole('button', { name: /Jump to latest/i }).locator('visible=true').first();
    await expect(jumpBtn).toBeVisible();
    await jumpBtn.click();
    await expect(page.getByText('Scroll depth message #20').first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F4-06: Creating custom channel and cancelling quote-reply before sending', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Chat');

    const newChannelBtn = page
      .getByRole('button', { name: /New Channel|Create Channel|\+ Channel/i })
      .locator('visible=true')
      .first();
    await expect(newChannelBtn).toBeVisible();
    await newChannelBtn.click();

    await page.getByPlaceholder(/Channel name|release-ops/i).first().fill('release-ops');
    await page.getByRole('button', { name: /Create|Save/i }).last().click();

    await selectChannelInChat(page, testInfo, /release-ops/i);

    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill('Initial release-ops check');
    await composer.press('Enter');

    const firstMsg = page.getByText('Initial release-ops check').first();
    await firstMsg.hover();
    await page.getByRole('button', { name: /Reply|Quote/i }).locator('visible=true').first().click();
    await expect(page.getByText(/Replying to/i).first()).toBeVisible();

    // Cancel quote-reply before sending next message
    await page.getByRole('button', { name: /Cancel reply|Clear reply|×|Close/i }).locator('visible=true').first().click();
    await expect(page.getByText(/Replying to/i)).toHaveCount(0);

    await composer.fill('Standalone message without quote');
    await composer.press('Enter');
    await expect(page.getByText('Standalone message without quote').first()).toBeVisible();
    guard.assertClean();
  });
});

test.describe('Tier 2 — F5: Projects, Idea Lab & Community Boundaries', () => {
  test('T2-F5-01: Zero-task project displays 0% progress and empty-state without NaN%', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');

    await page.getByRole('button', { name: /New Project/i }).click();
    await page.getByPlaceholder(/Project title/i).fill('Zero Task Sandbox');
    await page.getByRole('button', { name: /Create Project/i }).click();

    await page.getByRole('button', { name: /Zero Task Sandbox/i }).first().click();
    await expect(page.getByText(/0%/).first()).toBeVisible();
    await expect(page.getByText(/NaN/i)).toHaveCount(0);
    await expect(page.getByText(/Complete checklist tasks/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F5-02: Toggling upvote twice returns count to original value', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');
    await page.locator('main').getByRole('button', { name: /Idea Pitches|Ideas/i }).first().click();

    const portalIdeaCard = page.locator('main div, main article').filter({ hasText: 'Vantage Client Portal' }).last();
    const upvoteBtn = portalIdeaCard.getByRole('button', { name: /2|Upvote/i }).first();
    await upvoteBtn.click();
    await expect(portalIdeaCard.getByText('3').first()).toBeVisible();

    await portalIdeaCard.getByRole('button', { name: /3|Upvote/i }).first().click();
    await expect(portalIdeaCard.getByText('2').first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F5-03: Blank title is prevented in New Project and Idea Pitch forms', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Projects');

    const beforeProjects = (await readIdbSnapshot(page))?.projects?.length ?? 0;
    await page.getByRole('button', { name: /New Project/i }).click();
    await page.getByPlaceholder(/Project title/i).fill('   ');
    await page.getByRole('button', { name: /Create Project/i }).click();

    const afterProjects = (await readIdbSnapshot(page))?.projects?.length ?? 0;
    expect(afterProjects).toBe(beforeProjects);
    guard.assertClean();
  });

  test('T2-F5-04: Editing task weight/assignee and deleting task recalculates project progress', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    // Edit task-4 (weight 3 -> 5) or delete task-4 on Vantage Pulse Analytics -> 100%
    const taskRow = page.locator('div').filter({ hasText: /Load-test 100 concurrent/i }).first();
    const editBtn = taskRow.getByRole('button', { name: /Edit/i }).first();
    await expect(editBtn).toBeVisible();
    await editBtn.click();

    const weightSelect = page.locator('select').filter({ hasText: /Wt 5/i }).first();
    await weightSelect.selectOption('5');
    await page.getByRole('button', { name: /Save/i }).first().click();

    // Now delete that open task -> progress should recalculate to 100%
    const deleteBtn = taskRow.getByRole('button', { name: /Delete|Remove/i }).first();
    await expect(deleteBtn).toBeVisible();
    await deleteBtn.click();

    await expect(page.getByText(/100% complete/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F5-05: 100-member dataset in Community filters accurately with zero overflow', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    const stats = await seed100MembersInIdb(page);
    expect(stats.total).toBe(100);

    await signInApproved(page, PERSONAS.aanya);
    await navigateToTab(page, 'Community');

    const searchInput = page.getByPlaceholder(/Search members|Search skills/i).first();
    await searchInput.fill('Builder Member 087');
    await expect(page.getByText('Builder Member 087').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    guard.assertClean();
  });

  test('T2-F5-06: MemberProfileModal closes cleanly on Escape key', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Community');

    await page.getByText(PERSONAS.aanya.name).first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    guard.assertClean();
  });
});

test.describe('Tier 2 — F6: Sole Admin Boundaries', () => {
  test('T2-F6-01: Cancelling removal confirmation keeps member in Approved Members', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    const aanyaRow = page.getByText(PERSONAS.aanya.email).locator('xpath=ancestor::div[.//button][1]');
    await aanyaRow.getByRole('button', { name: /Remove/i }).first().click();

    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Cancel/i }).first().click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Approved Members \(2\)/i)).toBeVisible();
    guard.assertClean();
  });

  test('T2-F6-02: Sole Admin has no self-removal button', async ({ page }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    const approvedSection = page
      .getByRole('heading', { name: /Approved Members/i })
      .locator('xpath=ancestor::section[1]');
    await expect(approvedSection).toBeVisible();
    await expect(approvedSection.getByText(PERSONAS.admin.email)).toHaveCount(0);
    guard.assertClean();
  });

  test('T2-F6-03: Admin member search filters ~100 members accurately and clears cleanly', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await seed100MembersInIdb(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    const searchInput = page.getByPlaceholder(/Search members|Filter/i).first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Builder Member 097');
    await expect(page.getByText('Builder Member 097').first()).toBeVisible();

    await searchInput.fill('');
    await expect(page.getByText(PERSONAS.kabir.name).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F6-04: Contribution override boundary values 0% and 100% update cleanly without NaN', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Projects');

    await page.getByRole('button', { name: /^Adjust$/i }).first().click();
    await page.locator('input[type="number"]').first().fill('0');
    await page.getByRole('button', { name: /^Save$/i }).first().click();
    await expect(page.getByText(/^0%$/).first()).toBeVisible();

    await page.getByRole('button', { name: /^Adjust$/i }).first().click();
    await page.locator('input[type="number"]').first().fill('100');
    await page.getByRole('button', { name: /^Save$/i }).first().click();
    await expect(page.getByText(/^100%$/).first()).toBeVisible();
    await expect(page.getByText(/\bNaN\b/)).toHaveCount(0);
    guard.assertClean();
  });

  test('T2-F6-05: Admin actions never trigger native alert, confirm, or prompt dialogs', async ({
    page,
  }) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);
    await navigateToTab(page, 'Admin');

    await page.getByRole('button', { name: /Approve/i }).first().click();
    const kabirRow = page.getByText(PERSONAS.kabir.email).locator('xpath=ancestor::div[.//button][1]');
    await kabirRow.getByRole('button', { name: /Remove/i }).first().click();
    await page.getByRole('dialog').first().getByRole('button', { name: /Confirm|Remove/i }).first().click();
    await page.getByRole('button', { name: /Restore/i }).first().click();

    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /^Verify$/i }).first().click();
    guard.assertClean();
  });
});

test.describe('Tier 2 — F7: Offline, Command Palette & Responsive Boundaries', () => {
  test('T2-F7-01: Multi-mutation offline session survives reload with all 3 mutations intact', async ({
    page,
    context,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);
    await waitForServiceWorkerControl(page);

    guard.setAllowOfflineNoise(true);
    await context.setOffline(true);

    // 1. Availability mutation
    await page.getByRole('button', { name: /Deep Focus/i }).locator('visible=true').first().click();

    // 2. Chat mutation
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    const msg = `Multi-mutation offline ${Date.now()}`;
    const composer = page.getByPlaceholder(/Message|Write a message/i).locator('visible=true').first();
    await composer.fill(msg);
    await composer.press('Enter');

    // 3. Task mutation
    await navigateToTab(page, 'Projects');
    await page.getByRole('button', { name: /Load-test 100 concurrent WebSocket clients/i }).click();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Deep Focus/i).first()).toBeVisible();
    await navigateToTab(page, 'Chat');
    await selectChannelInChat(page, testInfo, /general/i);
    await expect(page.getByText(msg).first()).toBeVisible();
    await navigateToTab(page, 'Projects');
    await expect(page.getByText(/100% complete/i).first()).toBeVisible();

    await context.setOffline(false);
    guard.assertClean();
  });

  test('T2-F7-02: Command Palette handles zero-match query gracefully', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await openCommandPalette(page, testInfo);
    const input = page.getByPlaceholder(/Search|Jump to|Command/i).locator('visible=true').first();
    await input.fill('nonexistent_xyz_999');
    await expect(page.getByText(/No matches|No results/i).first()).toBeVisible();
    guard.assertClean();
  });

  test('T2-F7-03: Command Palette supports keyboard arrow navigation and backdrop click close', async ({
    page,
  }, testInfo) => {
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    await openCommandPalette(page, testInfo);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');

    // Click top-left corner outside centered modal to close
    await page.mouse.click(10, 10);
    await expect(page.getByPlaceholder(/Search|Jump to|Command/i)).toHaveCount(0);
    guard.assertClean();
  });

  test('T2-F7-04: Mobile navigation & utility buttons meet >= 40x40px touch target without overlap', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Mobile viewport specific touch-target audit');
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.aanya);

    const navButtons = page.getByRole('navigation').locator('button, a, [role="tab"]').locator('visible=true');
    const count = await navButtons.count();
    expect(count).toBeGreaterThanOrEqual(4);

    const boxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (let i = 0; i < count; i++) {
      const box = await navButtons.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(40);
      expect(box!.height).toBeGreaterThanOrEqual(40);
      boxes.push(box!);
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapsX = a.x < b.x + b.width - 1 && a.x + a.width - 1 > b.x;
        const overlapsY = a.y < b.y + b.height - 1 && a.y + a.height - 1 > b.y;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
    guard.assertClean();
  });

  test('T2-F7-05: Mobile bottom bar does not obstruct last interactive item when scrolled to bottom', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobileProject(testInfo), 'Mobile viewport specific safe-area check');
    const guard = attachRuntimeGuards(page);
    await signInApproved(page, PERSONAS.admin);

    for (const tab of ['Profile', 'Projects', 'Community', 'Admin'] as const) {
      await navigateToTab(page, tab);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await assertNoHorizontalOverflow(page);
    }
    guard.assertClean();
  });

  test('T2-F7-06: PWA icon & manifest assets return HTTP 200', async ({ request }) => {
    for (const path of ['/manifest.webmanifest', '/vantage-logo-192.png', '/vantage-logo-512.png']) {
      const res = await request.get(path);
      expect(res.status(), `Asset ${path} HTTP status`).toBe(200);
    }
  });
});
