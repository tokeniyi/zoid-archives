import { SetMetadata } from '@nestjs/common';
import { ApplicationRole } from '../interfaces/authenticated-user.interface';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: ApplicationRole[]) =>
  SetMetadata(ROLES_KEY, roles);
