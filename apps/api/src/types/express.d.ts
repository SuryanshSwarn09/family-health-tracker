import type { AuthUserDto } from '@fht/shared';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        sessionId: string;
        csrfToken: string;
        user: AuthUserDto;
        familyGroupId: string;
        patientId: string;
      };
    }
  }
}

export {};
