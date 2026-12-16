import type { DataRole } from '../core/data.ts';
import { ROLE_LABELS } from '../core/rules';
import styles from './RoleBadge.module.css';

export interface RoleBadgeProps {
  readonly role: DataRole;
}

export function RoleBadge({ role }: RoleBadgeProps) {
  const roleClass = styles[`role_${role}`] ?? '';
  const label = role === 'unassigned' ? 'Unassigned' : ROLE_LABELS[role];
  return (
    <span className={`${styles['badge']} ${roleClass}`}>
      {label}
    </span>
  );
}
