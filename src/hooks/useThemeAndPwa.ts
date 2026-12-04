import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { ThemeMode } from '../types/vantage';

const THEME_KEY = 'vantage_theme_v1';

export type InstallPlatform =
  | 'ios-safari'
  | 'mac-safari'
  | 'android'
  | 'desktop-chromium'
  | 'other';

function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios-safari';
  if (/Android/i.test(ua)) return 'android';
  const isSafari =
    /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua);
  if (isSafari && /Macintosh/i.test(ua)) return 'mac-safari';
  if (/Chrome|Edg|Chromium/i.test(ua)) return 'desktop-chromium';
  return 'other';
}

function checkIsInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
  return Boolean(standaloneMedia || iosStandalone);
}

export function useThemeAndPwa() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'sumi';
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'portal' ? 'portal' : 'sumi';
  });

  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(checkIsInstalled);
  const platform = useMemo<InstallPlatform>(detectPlatform, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW() {},
    onRegisterError() {},
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'portal' ? '#05060B' : '#F6F9FE');
    }
  }, [theme]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    const mql = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = () => setIsInstalled(checkIsInstalled());

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    mql?.addEventListener?.('change', onDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      mql?.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'sumi' ? 'portal' : 'sumi'));
  }, []);

  const promptInstall = useCallback(async () => {
    if (!installPrompt) return false;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (choice?.outcome === 'accepted') {
      setIsInstalled(true);
      return true;
    }
    return false;
  }, [installPrompt]);

  return {
    theme,
    setTheme,
    toggleTheme,
    platform,
    isInstalled,
    canInstall: Boolean(installPrompt),
    canShowInstallCta: !isInstalled,
    promptInstall,
    needRefresh,
    applyUpdate: () => updateServiceWorker(true),
    dismissUpdate: () => setNeedRefresh(false),
  };
}
