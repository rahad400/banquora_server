// This middleware checks if the logged-in user has an allowed role.
// Roles supported: customer, manager, admin.

import { sendError } from "../utils/sendResponse.js";

// Step 1: Return a middleware function that checks allowedRoles
export function checkRole(allowedRoles, deniedMessage) {
  return function verifyUserRole(req, res, next) {
    try {
      // Step 2: Make sure checkLogin ran first and set req.user
      if (!req.user || !req.user.role) {
        return sendError(res, "Please log in first", 401);
      }

      // Step 3: Check if the user's role is inside allowedRoles
      const userRole = req.user.role;
      const isAllowed = allowedRoles.includes(userRole);

      if (!isAllowed) {
        return sendError(res, deniedMessage || "Access denied. You do not have permission", 403);
      }

      // Step 4: Role is allowed, move to the next handler
      return next();
    } catch (error) {
      return sendError(res, "Role check failed", 500);
    }
  };
}
