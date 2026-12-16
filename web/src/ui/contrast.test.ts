import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.ts';

function readThemeTokens(): ReadonlyMap<string, string> {
  const css = readFileSync(new URL('../styles/theme.css', import.meta.url), 'utf8');
  const tokens = new Map<string, string>();
  const pattern = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  for (const match of css.matchAll(pattern)) {
    const name = match[1];
    const value = match[2];
    if (name !== undefined && value !== undefined) {
      tokens.set(name, value);
    }
  }
  return tokens;
}

function requireToken(tokens: ReadonlyMap<string, string>, name: string): string {
  const value = tokens.get(name);
  if (value === undefined) {
    throw new Error(`Missing hex token ${name}`);
  }
  return value;
}

const tokens = readThemeTokens();
const surfaces = ['--bg-canvas', '--bg-surface', '--bg-elevated', '--bg-hover', '--bg-input'];
const smallTextTokens = ['--text-muted', '--text-secondary'];

describe('small-text theme contrast', () => {
  it('meets WCAG AA (4.5:1) on every surface background', () => {
    for (const textToken of smallTextTokens) {
      const foreground = requireToken(tokens, textToken);
      for (const surfaceToken of surfaces) {
        const background = requireToken(tokens, surfaceToken);
        expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('computes known contrast ratios', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#8b9bb4', '#8b9bb4')).toBeCloseTo(1, 5);
  });
});
