import { Request, Response, NextFunction } from 'express';

// Extend Express Request to include user info
declare global {
     namespace Express {
          interface Request {
               userId?: string;
               userEmail?: string;
          }
     }
}

/**
 * Middleware to extract user info from request headers
 * Frontend should send X-User-Id header from Auth.js session
 */
export function extractUser(req: Request, res: Response, next: NextFunction) {
     const userId = req.headers['x-user-id'] as string;
     const userEmail = req.headers['x-user-email'] as string;

     if (userId) {
          req.userId = userId;
     }
     if (userEmail) {
          req.userEmail = userEmail;
     }

     next();
}

/**
 * Middleware to require authentication
 * Rejects requests without valid user session
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
     if (!req.userId) {
          res.status(401).json({ error: 'Authentication required' });
          return;
     }
     next();
}

/**
 * Middleware to require ownership of a resource
 * Expects resource to have a userId field
 */
export function requireOwnership(resourceUserId: string) {
     return (req: Request, res: Response, next: NextFunction) => {
          if (!req.userId) {
               res.status(401).json({ error: 'Authentication required' });
               return;
          }

          if (req.userId !== resourceUserId) {
               res.status(403).json({ error: 'You do not have permission to modify this resource' });
               return;
          }

          next();
     };
}
