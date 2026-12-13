import type { RequestHandler } from 'express';
import { HttpError } from '../shared/errors.ts';
import type { StaffAuthenticator, StaffRole } from './staff.ts';

export function requireStaff(
  authenticate: StaffAuthenticator | undefined,
  ...allowedRoles: StaffRole[]
): RequestHandler {
  return async (request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(
      request.get('Authorization') ?? '',
    )?.[1];
    if (!token) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new HttpError(
        401,
        'UNAUTHENTICATED',
        'A valid staff access token is required',
      );
    }
    if (!authenticate) {
      throw new HttpError(
        503,
        'AUTH_UNAVAILABLE',
        'Staff authentication is temporarily unavailable',
      );
    }

    try {
      const staff = await authenticate(token);
      if (!allowedRoles.includes(staff.role)) {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'This action requires a different staff role',
        );
      }
      response.locals.staff = staff;
      next();
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        response.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
      }
      throw error;
    }
  };
}
