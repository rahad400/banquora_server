// User routes. Login/register Better Auth (frontend) kore,
// token-o Better Auth dey. Server shudhu token verify kore.
// Endpoint: GET /api/users/me

import express from "express";
import { checkLogin } from "../middleware/checkLogin.js";
import { sendSuccess } from "../utils/sendResponse.js";

const usersRouter = express.Router();

// Route 1: Logged-in user ke? -> GET /api/users/me
usersRouter.get("/me", checkLogin, async (req, res) => {
  return sendSuccess(res, { user: req.user }, 200);
});

export default usersRouter;
