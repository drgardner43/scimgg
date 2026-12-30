// @vitest-environment happy-dom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const clipboard = vi.hoisted(() => ({ text: null as string | null }));
const replaceAllSettings = vi.hoisted(() => vi.fn(() => true));
vi.mock('../../util/clipboard', () => ({
  copyToClipboard: async (text: string) => {
    clipboard.text = text;
    return true;
  },
}));
vi.mock('../../util/tilePackIO', () => ({ readFromClipboard: async () => clipboard.text }));
vi.mock('../../util/storage', async (original) => ({
  ...(await original<typeof import('../../util/storage')>()),
  replaceAllSettings,
}));

import { saveSetting } from '../../util/storage';
import { SettingsTransfer } from '../SettingsTransfer';

beforeEach(() => {
  localStorage.clear();
  clipboard.text = null;
  replaceAllSettings.mockReset().mockReturnValue(true);
});
afterEach(() => localStorage.clear());

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('copies the settings, and imports them only once confirmed', async () => {
  saveSetting('osrs-anti-drag', { enabled: true });
  const reload = vi.fn();
  render(<SettingsTransfer reload={reload} />);
  press('Copy');
  await screen.findByText('Copied.');

  press('Paste');
  await screen.findByRole('button', { name: 'Replace' });
  expect(screen.getByRole('alert').textContent).toMatch(/overwrites everything/);
  expect(replaceAllSettings).not.toHaveBeenCalled();
  press('Cancel');
  expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();

  press('Paste');
  await screen.findByRole('button', { name: 'Replace' });
  press('Replace');
  expect(replaceAllSettings).toHaveBeenCalledWith({ 'osrs-anti-drag': { enabled: true } });
  expect(reload).toHaveBeenCalledOnce();
});

it('offers the reload again when the player stays on the page', async () => {
  clipboard.text = '{"format":"scimgg-settings","version":1,"settings":{}}';
  const reload = vi.fn();
  render(<SettingsTransfer reload={reload} />);
  press('Paste');
  await screen.findByRole('button', { name: 'Replace' });
  press('Replace');
  expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull();
  press('Reload');
  expect(reload).toHaveBeenCalledTimes(2);
  expect(replaceAllSettings).toHaveBeenCalledOnce();
});

it('reads a chosen file', async () => {
  render(<SettingsTransfer reload={vi.fn()} />);
  const file = new File(['{"format":"scimgg-settings","version":1,"settings":{}}'], 'settings.json');
  fireEvent.change(screen.getByLabelText('Settings file'), { target: { files: [file] } });
  await screen.findByRole('button', { name: 'Replace' });
});

it('says why nothing was imported', async () => {
  const reload = vi.fn();
  render(<SettingsTransfer reload={reload} />);
  press('Paste');
  await screen.findByText(/Could not read the clipboard/);
  clipboard.text = 'hello';
  press('Paste');
  await screen.findByText('The clipboard has no Scim.GG settings.');

  clipboard.text = '{"format":"scimgg-settings","version":1,"settings":{}}';
  replaceAllSettings.mockReturnValue(false);
  press('Paste');
  await screen.findByRole('button', { name: 'Replace' });
  press('Replace');
  await waitFor(() => screen.getByText(/Nothing was changed/));
  expect(reload).not.toHaveBeenCalled();
});
