import { readFileSync } from 'node:fs';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/app/App';

vi.mock('@/platform', async () => {
  const { webPlatform } = await import('@/platform/webPlatform');
  return { platform: { ...webPlatform, kind: 'android', isDesktop: false } };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.__daftarBoot;
  document.getElementById('boot-error')?.remove();
});

describe('startup splash', () => {
  it('is lifted on Android after the first render and the guard is told', async () => {
    const ready = vi.fn();
    window.__daftarBoot = { ready, fail: vi.fn() };
    document.documentElement.classList.add('desktop-booting');
    render(<App />);
    expect(document.documentElement.classList.contains('desktop-booting')).toBe(false);
    await waitFor(() => expect(ready).toHaveBeenCalled());
  });
});

/** Runs the real inline script from index.html. */
function installGuard(): void {
  const html = readFileSync('index.html', 'utf8');
  const source = /<script id="boot-guard">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!source) throw new Error('boot guard not found');
  new Function(source)();
}

describe('startup guard', () => {
  const box = () => document.getElementById('boot-error');

  it('shows the error text and a retry button when startup fails, keeping data', () => {
    vi.useFakeTimers();
    localStorage.setItem('keep', '1');
    installGuard();
    document.documentElement.classList.add('desktop-booting');
    window.__daftarBoot?.fail(new Error('IndexedDB exploded'));
    expect(box()?.textContent).toContain('IndexedDB exploded');
    expect(box()?.querySelector('button')).not.toBeNull();
    expect(document.documentElement.classList.contains('desktop-booting')).toBe(false);
    expect(localStorage.getItem('keep')).toBe('1');
  });

  it('appears after a timeout and disappears if startup finishes late', () => {
    vi.useFakeTimers();
    installGuard();
    vi.advanceTimersByTime(11_000);
    expect(box()).toBeNull();
    vi.advanceTimersByTime(2_000);
    expect(box()).not.toBeNull();
    window.__daftarBoot?.ready();
    expect(box()).toBeNull();
  });

  it('stays away once the app is ready', () => {
    vi.useFakeTimers();
    installGuard();
    window.__daftarBoot?.ready();
    window.__daftarBoot?.fail(new Error('later'));
    vi.advanceTimersByTime(60_000);
    expect(box()).toBeNull();
  });
});
