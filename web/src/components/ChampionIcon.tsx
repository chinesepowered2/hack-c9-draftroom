import { useState } from 'react';
import { championIconUrl } from '../core/data.ts';
import type { Role } from '../core/rules';
import styles from './ChampionIcon.module.css';

export interface ChampionIconProps {
  readonly name: string;
  readonly ddKey: string;
  readonly ddVersion: string;
  readonly primaryRole?: Role;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly dimmed?: boolean;
}

function makeMonogram(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0]?.[0] ?? '';
    const second = words[1]?.[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function ChampionIcon({
  name,
  ddKey,
  ddVersion,
  primaryRole,
  size = 'md',
  dimmed = false,
}: ChampionIconProps) {
  const url = championIconUrl(ddVersion, ddKey);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const hasFailed = failedUrl === url;

  const roleClass = primaryRole !== undefined ? styles[`role_${primaryRole}`] : styles['role_default'];
  const frameClass = [
    styles['frame'],
    styles[`size_${size}`],
    roleClass,
    dimmed ? styles['dimmed'] : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (hasFailed) {
    return (
      <span className={frameClass} aria-hidden="true">
        <span className={styles['monogram']}>{makeMonogram(name)}</span>
      </span>
    );
  }

  return (
    <span className={frameClass} aria-hidden="true">
      <img
        className={styles['img']}
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => {
          setFailedUrl(url);
        }}
      />
    </span>
  );
}
