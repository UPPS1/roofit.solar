// User row → contract `StaffUser` (BE-2.3). The password hash never leaves the database layer.
import type { StaffUser } from '@roofit/contracts';
import type { User } from '../../generated/prisma/client';

export function toStaffUser(u: User): StaffUser {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}
