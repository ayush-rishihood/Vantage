import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

export const ADMIN_EMAIL = 'vantage6174@gmail.com';
export const THEME_STORAGE_KEY = 'vantage_theme_v1';
export const IDB_NAME = 'vantage_offline_v1';

export const PERSONAS = {
  admin: {
    id: 'user-admin',
    name: 'Shivraj (Vantage Admin)',
    shortName: 'Shivraj',
    email: 'vantage6174@gmail.com',
    role: 'Founder & Systems Architect',
  },
  aanya: {
    id: 'user-aanya',
    name: 'Aanya Verma',
    shortName: 'Aanya',
    email: 'aanya@vantage.dev',
    role: 'Staff Product Designer',
  },
  kabir: {
    id: 'user-kabir',
    name: 'Kabir Mehta',
    shortName: 'Kabir',
    email: 'kabir@vantage.dev',
    role: 'Backend & AI Engineer',
  },
  rohan: {
    id: 'user-pending',
    name: 'Rohan Kulkarni',
    shortName: 'Rohan',
    email: 'rohan.new@gmail.com',
    role: 'Full-Stack Developer',
  },
} as const;

export type CoreTab = 'Profile' | 'Chat' | 'Projects' | 'Community' | 'Admin';

export interface RuntimeGuard {
  errors: string[];
  setAllowOfflineNoise: (allow: boolean) => void;
  assertClean: () => void;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isMobileProject(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'mobile';
}

export function attachRuntimeGuards(page: Page): RuntimeGuard {
  const errors: string[] = [];
  let allowOfflineNoise = false;

  page.on('dialog', (dialog) => {
    const msg = `Unexpected native browser ${dialog.type()}: ${dialog.message()}`;
    errors.push(msg);
    void dialog.dismiss().catch(() => {});
  });

  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (
      allowOfflineNoise &&
      (/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to load resource|net::ERR_/i.test(text) ||
        /fonts\.googleapis|fonts\.gstatic/i.test(text))
    ) {
      return;
    }
    errors.push(`console.error: ${text}`);
  });

  return {
    errors,
    setAllowOfflineNoise: (allow: boolean) => {
      allowOfflineNoise = allow;
    },
    assertClean: () => {
      expect(errors, `Runtime/console/dialog errors detected:\n${errors.join('\n')}`).toEqual([]);
    },
  };
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

export async function waitForServiceWorkerControl(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 4000));
    const ready = (async () => {
      try {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise<void>((resolve) => {
            const onControllerChange = () => {
              navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
              resolve();
            };
            navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
            setTimeout(resolve, 2000);
          });
        }
      } catch {
        // Ignore if SW unavailable
      }
    })();
    await Promise.race([ready, timeout]);
  });
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#root')).not.toBeEmpty();
}

export async function signInAsDemo(page: Page, personaFullName: string): Promise<void> {
  const btn = page
    .getByRole('button', { name: new RegExp(escapeRegex(personaFullName), 'i') })
    .first();
  await expect(btn).toBeVisible();
  await btn.click();
}

export async function signInApproved(
  page: Page,
  persona: (typeof PERSONAS)['admin' | 'aanya' | 'kabir' | 'rohan'],
): Promise<void> {
  await openApp(page);
  await signInAsDemo(page, persona.name);
  await expect(page.getByText(/Enter Vantage Portal/i)).toBeHidden({ timeout: 6000 });
}

export async function signOut(page: Page): Promise<void> {
  const directSignOut = page.getByRole('button', { name: /sign out/i }).locator('visible=true').first();
  if ((await directSignOut.count()) > 0 && (await directSignOut.isVisible())) {
    await directSignOut.click();
  } else {
    // On mobile or collapsed menu, open the account / avatar menu trigger first
    const accountMenuTrigger = page
      .getByRole('button', { name: /account|member menu|user menu|profile menu|open menu/i })
      .locator('visible=true')
      .first();

    if ((await accountMenuTrigger.count()) > 0 && (await accountMenuTrigger.isVisible())) {
      await accountMenuTrigger.click();
    } else {
      // Fallback: header button with user's initials or avatar next to theme/search
      const headerMenuBtn = page
        .locator('header button')
        .filter({ hasNotText: /Sumi|Obsidian|Portal|Search|⌘K|Install|Update/i })
        .locator('visible=true')
        .last();
      await headerMenuBtn.click();
    }

    const menuSignOut = page
      .getByRole('button', { name: /sign out/i })
      .or(page.getByRole('menuitem', { name: /sign out/i }))
      .locator('visible=true')
      .first();
    await expect(menuSignOut).toBeVisible();
    await menuSignOut.click();
  }

  await expect(page.getByText(/Enter Vantage Portal/i)).toBeVisible({ timeout: 6000 });
}

export async function getVisibleNavItem(page: Page, tab: CoreTab): Promise<Locator> {
  const pattern = new RegExp(`^\\s*${tab}(?:\\s+\\d+|\\s*)$`, 'i');
  const navMatch = page
    .getByRole('navigation')
    .locator('button, a, [role="tab"]')
    .filter({ hasText: pattern })
    .locator('visible=true')
    .first();

  if ((await navMatch.count()) > 0) {
    return navMatch;
  }

  // Fallback for aria-label="Profile" etc.
  return page
    .getByRole('navigation')
    .getByRole('button', { name: new RegExp(`^${tab}\\b`, 'i') })
    .locator('visible=true')
    .first();
}

export async function navigateToTab(page: Page, tab: CoreTab): Promise<void> {
  const item = await getVisibleNavItem(page, tab);
  await expect(item, `Navigation tab "${tab}" should be visible`).toBeVisible();
  await item.click();
}

export async function hasNavTab(page: Page, tab: CoreTab): Promise<boolean> {
  const pattern = new RegExp(`^\\s*${tab}(?:\\s+\\d+|\\s*)$`, 'i');
  const count = await page
    .getByRole('navigation')
    .locator('button, a, [role="tab"]')
    .filter({ hasText: pattern })
    .locator('visible=true')
    .count();
  return count > 0;
}

export async function getThemeState(page: Page) {
  return page.evaluate((key) => {
    const dataTheme = document.documentElement.getAttribute('data-theme');
    const storageTheme = localStorage.getItem(key);
    const metaThemeColor =
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null;
    return { dataTheme, storageTheme, metaThemeColor };
  }, THEME_STORAGE_KEY);
}

export async function getThemeToggleButton(page: Page): Promise<Locator> {
  const btn = page
    .getByRole('button', {
      name: /Obsidian Portal|Sumi Ink|Sumi-nagashi|Sumi|Switch to .*mode|Toggle theme/i,
    })
    .locator('visible=true')
    .first();
  return btn;
}

export async function toggleTheme(page: Page): Promise<void> {
  const btn = await getThemeToggleButton(page);
  await expect(btn).toBeVisible();
  await btn.click();
}

export async function inspectSumiCanvas(page: Page) {
  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(viewport.width * 0.95);
  expect(box!.height).toBeGreaterThanOrEqual(viewport.height * 0.95);

  const sample = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const dataUrl = c.toDataURL('image/png');
    const ctx = c.getContext('2d');
    if (!ctx) {
      return { dataUrl, distinctColors: 0, hasBlueChannel: false, width: c.width, height: c.height };
    }
    const stepX = Math.max(1, Math.floor(c.width / 24));
    const stepY = Math.max(1, Math.floor(c.height / 24));
    const seen = new Set<string>();
    let hasBlueTint = false;
    const imgData = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let y = 0; y < c.height; y += stepY) {
      for (let x = 0; x < c.width; x += stepX) {
        const idx = (y * c.width + x) * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        const a = imgData[idx + 3];
        seen.add(`${r >> 3},${g >> 3},${b >> 3},${a >> 3}`);
        if (a > 0 && b >= r && b > 100) {
          hasBlueTint = true;
        }
      }
    }
    return {
      dataUrl,
      distinctColors: seen.size,
      hasBlueChannel: hasBlueTint,
      width: c.width,
      height: c.height,
    };
  });

  return { canvas, sample };
}

export async function checkGlassContrast(page: Page): Promise<{
  checkedElements: number;
  minRatio: number;
  minCardAlpha: number;
}> {
  return page.evaluate(() => {
    const theme = document.documentElement.getAttribute('data-theme') ?? 'sumi';
    const baseBg = theme === 'portal' ? [5, 6, 11] : [246, 249, 254];

    function parseRgba(str: string): [number, number, number, number] | null {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    }

    function composite(fg: [number, number, number, number], bg: [number, number, number]): [number, number, number] {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    }

    function relLuminance([r, g, b]: [number, number, number]): number {
      const toLin = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
    }

    function contrastRatio(c1: [number, number, number], c2: [number, number, number]): number {
      const l1 = relLuminance(c1);
      const l2 = relLuminance(c2);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return (lighter + 0.05) / (darker + 0.05);
    }

    const cards = Array.from(document.querySelectorAll<HTMLElement>('.vantage-card, .vantage-glass'));
    let minCardAlpha = 1;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const bg = parseRgba(getComputedStyle(card).backgroundColor);
      if (bg && bg[3] > 0 && bg[3] < minCardAlpha) {
        minCardAlpha = bg[3];
      }
    }

    const textTargets = Array.from(
      document.querySelectorAll<HTMLElement>('h1, h2, h3, p, button'),
    ).filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && (el.textContent?.trim().length ?? 0) > 0;
    });

    let minRatio = 21;
    let checkedElements = 0;

    for (const el of textTargets.slice(0, 30)) {
      const style = getComputedStyle(el);
      const fg = parseRgba(style.color);
      if (!fg || fg[3] < 0.2) continue;

      // Walk ancestors to find opaque/translucent background
      let effectiveBg: [number, number, number] = [baseBg[0], baseBg[1], baseBg[2]];
      let cur: HTMLElement | null = el;
      const layers: [number, number, number, number][] = [];
      while (cur) {
        const bg = parseRgba(getComputedStyle(cur).backgroundColor);
        if (bg && bg[3] > 0.02) {
          layers.unshift(bg);
        }
        cur = cur.parentElement;
      }
      for (const layer of layers) {
        effectiveBg = composite(layer, effectiveBg);
      }

      const fgRgb = composite(fg, effectiveBg);
      const ratio = contrastRatio(fgRgb, effectiveBg);
      // Skip gradient-text headings where color is transparent or near-transparent
      if (style.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue;
      checkedElements++;
      if (ratio < minRatio) {
        minRatio = ratio;
      }
    }

    return { checkedElements, minRatio, minCardAlpha };
  });
}

export async function readIdbSnapshot(page: Page): Promise<any> {
  return page.evaluate((dbName) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('snapshot')) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction('snapshot', 'readonly');
        const getReq = tx.objectStore('snapshot').get('latest');
        getReq.onsuccess = () => {
          db.close();
          resolve(getReq.result ?? null);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error);
        };
      };
    });
  }, IDB_NAME);
}

export async function readIdbOutbox(page: Page): Promise<any[]> {
  return page.evaluate((dbName) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('outbox')) {
          db.close();
          resolve([]);
          return;
        }
        const tx = db.transaction('outbox', 'readonly');
        const getReq = tx.objectStore('outbox').getAll();
        getReq.onsuccess = () => {
          db.close();
          resolve(getReq.result ?? []);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error);
        };
      };
    });
  }, IDB_NAME);
}

export async function readIdbDemoSession(page: Page): Promise<string | null> {
  return page.evaluate((dbName) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('demo_session')) {
          db.close();
          resolve(null);
          return;
        }
        const tx = db.transaction('demo_session', 'readonly');
        const getReq = tx.objectStore('demo_session').get('current_user_id');
        getReq.onsuccess = () => {
          db.close();
          resolve(getReq.result ?? null);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error);
        };
      };
    });
  }, IDB_NAME);
}

export async function writeIdbDemoSession(page: Page, userId: string | null): Promise<void> {
  await page.evaluate(
    ({ dbName, uid }) => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('snapshot')) db.createObjectStore('snapshot');
          if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('demo_session')) db.createObjectStore('demo_session');
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('demo_session', 'readwrite');
          const store = tx.objectStore('demo_session');
          if (uid) {
            store.put(uid, 'current_user_id');
          } else {
            store.delete('current_user_id');
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      });
    },
    { dbName: IDB_NAME, uid: userId },
  );
}

export async function writeIdbSnapshot(page: Page, snapshot: unknown): Promise<void> {
  await page.evaluate(
    ({ dbName, snap }) => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('snapshot')) db.createObjectStore('snapshot');
          if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('demo_session')) db.createObjectStore('demo_session');
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('snapshot', 'readwrite');
          tx.objectStore('snapshot').put(snap, 'latest');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      });
    },
    { dbName: IDB_NAME, snap: snapshot },
  );
}

export async function seed100MembersInIdb(page: Page): Promise<{
  total: number;
  approved: number;
  pending: number;
  removed: number;
  targetMemberName: string;
  targetPendingName: string;
}> {
  // Ensure initial snapshot is hydrated by visiting root first
  await openApp(page);
  await expect
    .poll(async () => {
      const s = await readIdbSnapshot(page);
      return Array.isArray(s?.profiles) ? s.profiles.length : 0;
    })
    .toBeGreaterThanOrEqual(4);
  const existing = await readIdbSnapshot(page);
  const now = new Date().toISOString();
  const base = existing ?? {
    profiles: [],
    projects: [],
    tasks: [],
    overrides: [],
    channels: [],
    ideas: [],
    messages: [],
  };

  const baseProfiles: any[] = Array.isArray(base.profiles) ? base.profiles : [];
  const skillsPool = [
    ['TypeScript', 'React', 'Next.js'],
    ['Python', 'FastAPI', 'LLM Agents'],
    ['Figma', 'Design Systems', 'Tailwind CSS'],
    ['PostgreSQL', 'Supabase', 'Docker'],
    ['Rust', 'WebGPU', 'Edge AI'],
    ['Go', 'Kubernetes', 'System Design'],
  ];
  const learningPool = [['Rust', 'Edge AI'], ['Three.js', 'Motion Design'], ['Go', 'WebGPU']];
  const availPool = ['Building', 'Open to Collab', 'Deep Focus', 'Mentoring'];

  const synthetic: any[] = [];
  // Seed has 3 approved + 1 pending. Add 92 approved + 2 pending + 2 removed = 100 total (95 approved, 3 pending, 2 removed)
  for (let i = 5; i <= 100; i++) {
    let status: 'approved' | 'pending' | 'removed' = 'approved';
    if (i === 97 || i === 98) status = 'pending';
    if (i === 99 || i === 100) status = 'removed';

    const expert = skillsPool[i % skillsPool.length];
    const learning = learningPool[i % learningPool.length];
    synthetic.push({
      id: `user-synth-${String(i).padStart(3, '0')}`,
      email: `member${i}@vantage.dev`,
      full_name: `Builder Member ${String(i).padStart(3, '0')}`,
      role_title: i % 3 === 0 ? 'Staff Engineer' : i % 3 === 1 ? 'Product Designer' : 'AI Systems Builder',
      bio: `Community builder #${i} shipping reliable SaaS tools.`,
      availability: availPool[i % availPool.length],
      expert_skills: expert,
      learning_skills: learning,
      skill_levels: { [expert[0]]: 'Expert', [learning[0]]: 'Learning' },
      past_projects: [],
      status,
      is_admin: false,
      impact_score: status === 'approved' ? 100 + (i % 250) : 0,
      updated_at: now,
      created_at: now,
    });
  }

  const allProfiles = [...baseProfiles, ...synthetic];
  await writeIdbSnapshot(page, { ...base, profiles: allProfiles });

  return {
    total: allProfiles.length,
    approved: allProfiles.filter((p) => p.status === 'approved').length,
    pending: allProfiles.filter((p) => p.status === 'pending').length,
    removed: allProfiles.filter((p) => p.status === 'removed').length,
    targetMemberName: 'Builder Member 087',
    targetPendingName: 'Builder Member 097',
  };
}

export async function openCommandPalette(page: Page, testInfo: TestInfo): Promise<void> {
  if (isMobileProject(testInfo)) {
    const searchBtn = page
      .getByRole('button', { name: /⌘K|Command|Search/i })
      .locator('visible=true')
      .first();
    await expect(searchBtn).toBeVisible();
    await searchBtn.click();
  } else {
    const shortcut = process.platform === 'darwin' ? 'Meta+k' : 'Control+k';
    await page.keyboard.press(shortcut);
  }
  await expect(
    page.getByPlaceholder(/Search|Jump to|Command/i).locator('visible=true').first(),
  ).toBeVisible();
}

export async function selectChannelInChat(page: Page, testInfo: TestInfo, channelRegex: RegExp): Promise<void> {
  const channelItem = page
    .getByRole('button', { name: channelRegex })
    .locator('visible=true')
    .first();

  if ((await channelItem.count()) > 0 && (await channelItem.isVisible())) {
    await channelItem.click();
    return;
  }

  // On mobile, if already inside a thread, go back to room list first
  if (isMobileProject(testInfo)) {
    const backBtn = page
      .getByRole('button', { name: /Back|Rooms|Channels/i })
      .locator('visible=true')
      .first();
    if ((await backBtn.count()) > 0 && (await backBtn.isVisible())) {
      await backBtn.click();
      const target = page.getByRole('button', { name: channelRegex }).locator('visible=true').first();
      await expect(target).toBeVisible();
      await target.click();
      return;
    }
  }

  await expect(channelItem).toBeVisible();
  await channelItem.click();
}
