import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_ANDROID_CLIENT', 'true');
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  invoke.mockReset();
  invoke.mockImplementation((command: string) => {
    if (command === 'plugin:device-apps|get_selected_apps') {
      return Promise.resolve({ apps: [{ packageName: 'com.example.mail', label: 'Mail' }] });
    }
    return Promise.resolve(undefined);
  });
  vi.doMock('@tauri-apps/api/core', () => ({ invoke }));
});

afterEach(() => {
  vi.doUnmock('@tauri-apps/api/core');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Android device app confirmation', () => {
  it('does not launch a selected app when the user declines confirmation', async () => {
    const { executeDeviceAppTool } = await import('./device-apps');
    const confirm = vi.fn().mockResolvedValue(false);

    const result = await executeDeviceAppTool(
      'launch_selected_app',
      JSON.stringify({ packageName: 'com.example.mail' }),
      confirm,
    );

    expect(confirm).toHaveBeenCalledWith('Open Mail?');
    expect(JSON.parse(result)).toMatchObject({ ok: false });
    expect(invoke).not.toHaveBeenCalledWith(
      'plugin:device-apps|launch_app',
      expect.anything(),
    );
  });

  it('confirms screen sharing before reading a selected app', async () => {
    invoke.mockImplementation((command: string) => {
      if (command === 'plugin:device-apps|get_selected_apps') {
        return Promise.resolve({ apps: [{ packageName: 'com.example.mail', label: 'Mail' }] });
      }
      if (command === 'plugin:device-apps|read_app_screen') {
        return Promise.resolve({ visibleText: ['Inbox'] });
      }
      return Promise.resolve(undefined);
    });
    const { executeDeviceAppTool } = await import('./device-apps');
    const confirm = vi.fn().mockResolvedValue(true);

    const result = await executeDeviceAppTool(
      'read_selected_app_screen',
      JSON.stringify({ packageName: 'com.example.mail' }),
      confirm,
    );

    expect(confirm).toHaveBeenCalledWith(
      'Read visible text from Mail and send it to the configured OpenJarvis server?',
    );
    expect(invoke).toHaveBeenCalledWith(
      'plugin:device-apps|read_app_screen',
      { packageName: 'com.example.mail' },
    );
    expect(JSON.parse(result)).toEqual({ visibleText: ['Inbox'] });
  });
});
