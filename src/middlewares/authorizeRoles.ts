import { Request,Response,NextFunction } from "express";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export enum ROLES {
  ADMIN = 'ADMIN',
  DOCTOR = 'DOCTOR',
  PATIENT = 'PATIENT',
  NURSE = 'NURSE',
  STAFF = 'STAFF',
}


interface AuthUser {
  id: number;
  roles: ROLES[]; // multi-role support
}

export const authorizeRoles = (...allowedRoles: ROLES[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.user as AuthUser | undefined;

    if (!user) {
      return res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
    }

    // ADMIN = super role
    if (user.roles.includes(ROLES.ADMIN)) {
      return next();
    }

    const isAllowed = allowedRoles.some(role =>
      user.roles.includes(role)
    );

    if (!isAllowed) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'You do not have permission to perform this action',
      });
    }

    next();
  };
};
