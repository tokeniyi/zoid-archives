export type ApplicationRole = 'member' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string | undefined;
  role: ApplicationRole;
  accessToken: string;
}
