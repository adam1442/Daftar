import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, expect, it } from 'vitest';
import { TOUR_KEY } from '@/features/onboarding/Tour';
import { useSettingsStore } from '@/store/settingsStore';
import App from './App';

// The app imports this lazily after start-up; load it first so no import outlives the test.
beforeAll(() => import('@/features/system/background'));

it('boots, seeds the welcome page and opens settings', async () => {
  localStorage.setItem(TOUR_KEY, 'done');
  useSettingsStore.setState({ language: 'en' });
  render(<App />);
  await screen.findByRole('tree', {}, { timeout: 10_000 });
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/p\//), { timeout: 10_000 });
  expect(await screen.findByRole('textbox', { name: 'Page title' }, { timeout: 10_000 })).toHaveValue(
    'Welcome to Daftar',
  );
  expect(
    await screen.findByRole('textbox', { name: /^Content of/ }, { timeout: 10_000 }),
  ).toBeInTheDocument();
  const user = userEvent.setup();
  const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
  await user.click(within(sidebar).getByRole('button', { name: 'Settings' }));
  expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
}, 30_000);
