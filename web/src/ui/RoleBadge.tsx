import { ROLE_LABELS } from '../core/rules';
import type { Role } from '../core/rules';
import styles from './RoleBadge.module.css';

export interface RoleBadgeProps {
  readonly role: Role;
}

export function RoleBadge({ role }: RoleBadgeProps) {
  const roleClass = styles[`role_${role}`] ?? '';
  return (
    <span className={`${styles['badge']} ${roleClass}`}>
      {ROLE_LABELS[role]}
    </span>
  );
}
