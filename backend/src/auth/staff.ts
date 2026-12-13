export const staffRoles = ['admin', 'agent'] as const;

export type StaffRole = (typeof staffRoles)[number];

export interface StaffIdentity {
  userId: string;
  displayName: string;
  role: StaffRole;
}

export type StaffAuthenticator = (token: string) => Promise<StaffIdentity>;
