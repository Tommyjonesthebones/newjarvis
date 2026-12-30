import { invoke } from '@tauri-apps/api/core';
import type { ChatTool } from './sse';
import { isAndroidClient } from './api';

export interface DeviceApp {
  packageName: string;
  label: string;
  accessibilityEnabled?: boolean;
}

export const deviceAppTools: ChatTool[] = [
  {
    type: 'function',
    function: {
      name: 'list_selected_apps',
      description: 'List Android apps the user enabled for OpenJarvis. Only these apps may be launched or accessed.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'launch_selected_app',
      description: 'Launch an Android app the user explicitly selected in OpenJarvis settings. The user must confirm.',
      parameters: {
        type: 'object',
        properties: { packageName: { type: 'string' } },
        required: ['packageName'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_selected_app_screen',
      description: 'Read visible accessibility text from a selected Android app that has the separate UI-access option enabled. The user must confirm; the visible text is returned to the configured OpenJarvis server.',
      parameters: {
        type: 'object',
        properties: { packageName: { type: 'string' } },
        required: ['packageName'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'interact_with_selected_app',
      description: 'Perform one click, non-password text entry, or Back action in a selected app with UI access enabled. The user must confirm every action.',
      parameters: {
        type: 'object',
        properties: {
          packageName: { type: 'string' },
          action: { type: 'string', enum: ['click', 'type', 'back'] },
          elementIndex: { type: 'integer', minimum: 0 },
          elementLabel: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['packageName', 'action'],
        additionalProperties: false,
      },
    },
  },
];

type ConfirmDeviceAction = (message: string) => Promise<boolean>;

async function nativeInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isAndroidClient()) throw new Error('Android device access is available only in the Android app.');
  return invoke<T>(`plugin:device-apps|${command}`, args);
}

export const listInstalledApps = async () =>
  (await nativeInvoke<{ apps: DeviceApp[] }>('list_apps')).apps;
export const getSelectedApps = async () =>
  (await nativeInvoke<{ apps: DeviceApp[] }>('get_selected_apps')).apps;
export const setLaunchPackages = (packages: string[]) =>
  nativeInvoke<void>('set_launch_packages', { packages });
export const setAccessiblePackages = (packages: string[]) =>
  nativeInvoke<void>('set_accessible_packages', { packages });
export const isAccessibilityEnabled = async () =>
  (await nativeInvoke<{ enabled: boolean }>('is_accessibility_enabled')).enabled;
export const openAccessibilitySettings = () =>
  nativeInvoke<void>('open_accessibility_settings');

export async function executeDeviceAppTool(
  name: string,
  rawArguments: string,
  confirm: ConfirmDeviceAction,
): Promise<string> {
  let args: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawArguments || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Tool arguments must be an object');
    }
    args = parsed as Record<string, unknown>;
  } catch (error) {
    return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'Invalid tool arguments' });
  }

  try {
    if (name === 'list_selected_apps') {
      return JSON.stringify({ apps: await getSelectedApps() });
    }

    const packageName = typeof args.packageName === 'string' ? args.packageName : '';
    if (!packageName) return JSON.stringify({ ok: false, error: 'packageName is required' });
    const appLabel = (await getSelectedApps())
      .find((app) => app.packageName === packageName)?.label ?? packageName;

    if (name === 'launch_selected_app') {
      if (!await confirm(`Open ${appLabel}?`)) {
        return JSON.stringify({ ok: false, error: 'The user declined to open the app' });
      }
      await nativeInvoke<void>('launch_app', { packageName });
      return JSON.stringify({ ok: true, packageName });
    }

    if (name === 'read_selected_app_screen') {
      if (!await confirm(`Read visible text from ${appLabel} and send it to the configured OpenJarvis server?`)) {
        return JSON.stringify({ ok: false, error: 'The user declined to share app screen text' });
      }
      return JSON.stringify(await nativeInvoke('read_app_screen', { packageName }));
    }

    if (name === 'interact_with_selected_app') {
      const action = args.action;
      if (action !== 'click' && action !== 'type' && action !== 'back') {
        return JSON.stringify({ ok: false, error: 'Unsupported app action' });
      }
      const elementIndex = typeof args.elementIndex === 'number' ? args.elementIndex : -1;
      const elementLabel = typeof args.elementLabel === 'string' ? args.elementLabel : '';
      const text = typeof args.text === 'string' ? args.text : '';
      const actionDescription = action === 'type'
        ? `Enter “${text.slice(0, 200)}” into “${elementLabel}” in ${appLabel}`
        : action === 'click'
          ? `Click “${elementLabel}” in ${appLabel}`
          : `Press Back in ${appLabel}`;
      if (!await confirm(`${actionDescription}?`)) {
        return JSON.stringify({ ok: false, error: 'The user declined the app action' });
      }
      await nativeInvoke<void>('perform_app_action', {
        packageName,
        action,
        elementIndex,
        elementLabel,
        text,
      });
      return JSON.stringify({ ok: true, action, packageName });
    }

    return JSON.stringify({ ok: false, error: 'Unknown device app tool' });
  } catch (error) {
    return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}
