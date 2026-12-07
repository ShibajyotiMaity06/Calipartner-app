import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '@calipartner/ui/theme';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';

let tree: ReactTestRenderer | undefined;

describe('Dark mode lock and offline refresh pill', () => {
  it('locks Expo userInterfaceStyle to dark in app.config.ts', () => {
    const configSource = fs.readFileSync(path.resolve(__dirname, '../../app.config.ts'), 'utf8');
    expect(configSource).toContain("userInterfaceStyle: 'dark'");
    expect(configSource).not.toContain("userInterfaceStyle: 'automatic'");
    expect(configSource).not.toContain("userInterfaceStyle: 'light'");
  });

  it('ThemeProvider always resolves dark palette regardless of system mode', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let isDarkValue = false;
    function Probe() {
      const { isDark } = useTheme();
      isDarkValue = isDark;
      return null;
    }
    await act(async () => {
      tree = create(
        <ThemeProvider initialTheme="yellow">
          <Probe />
        </ThemeProvider>,
      );
    });
    expect(isDarkValue).toBe(true);
    await act(async () => {
      tree!.unmount();
    });
  });

  it('renders compact OfflineRefreshPill with Connect internet to refresh copy', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    await act(async () => {
      tree = create(<OfflineRefreshPill />);
    });
    const serialized = JSON.stringify(tree!.toJSON());
    expect(serialized).toContain('Connect internet to refresh');
    await act(async () => {
      tree!.unmount();
    });
  });
});
