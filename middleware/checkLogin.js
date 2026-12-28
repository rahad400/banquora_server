// This middleware checks login by verifying the Better Auth JWT token.
// Better Auth token sign kore, server JWKS public key diye verify kore.
// Tai server-e JWT_SECRET lage na.

import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { sendError } from "../utils/sendResponse.js";

// Step 1: Kon frontend theke token ashte pare
// Live site + local dev. Env-e BETTER_AUTH_URL thakle setao.
const allowedIssuers = [
  "https://banquora-phi.vercel.app",
  "http://localhost:3000",
];

if (process.env.BETTER_AUTH_URL) {
  const envIssuer = process.env.BETTER_AUTH_URL.replace(/\/+$/, "");
  if (!allowedIssuers.includes(envIssuer)) {
    allowedIssuers.push(envIssuer);
  }
}

// Step 2: Prottek issuer-er JWKS public key ekbar baniye rakho.
// jose nije key cache kore, prottek request-e download kore na.
const jwksByIssuer = new Map(
  allowedIssuers.map((issuer) => [
    issuer,
    createRemoteJWKSet(new URL(issuer + "/api/auth/jwks")),
  ])
);

// Step 3: Better Auth user-ke server "users" collection-e mirror koro.
// Role ar isActive-er asol source server DB.
// Admin role change / deactivate DB-te hoy, tai existing user-er
// role/isActive token diye overwrite korbo na.
// Shudhu notun user prothombar ashle token-er role nibo.
async function syncServerUser(payload) {
  const database = getDatabase();
  const usersCollection = database.collection("users");
  const email = String(payload.email || "").toLowerCase();

  // Age email diye khujo — purano server account thakle setai use hobe.
  const existingUser = email
    ? await usersCollection.findOne({ email })
    : null;

  if (existingUser) {
    await usersCollection.updateOne(
      { _id: existingUser._id },
      {
        $set: {
          fullName: payload.name || existingUser.fullName,
          betterAuthId: payload.sub,
          updatedAt: new Date(),
        },
      }
    );
    return {
      userId: existingUser._id.toString(),
      // DB-te role thakle setai final. Role na thakle token-er ta.
      role: existingUser.role || payload.role || "customer",
      isActive: existingUser.isActive,
    };
  }

  // Notun user hole Better Auth id diyei save koro.
  const newUserId = ObjectId.isValid(payload.sub)
    ? new ObjectId(payload.sub)
    : new ObjectId();

  await usersCollection.updateOne(
    { _id: newUserId },
    {
      $set: {
        fullName: payload.name || email.split("@")[0] || "User",
        email,
        betterAuthId: payload.sub,
        updatedAt: new Date(),
      },
      // role/isActive shudhu prothom insert-e bosbe.
      // Record age theke thakle admin-er deya role/isActive bodlabe na.
      $setOnInsert: {
        role: payload.role || "customer",
        isActive: true,
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );

  // Save howa user pore nao, jate DB role/isActive-i use hoy.
  const savedUser = await usersCollection.findOne({ _id: newUserId });

  return {
    userId: newUserId.toString(),
    role: savedUser?.role || payload.role || "customer",
    isActive: savedUser?.isActive,
  };
}

// Step 4: Protected route-er age token check koro
export async function checkLogin(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(res, "Please log in first", 401);
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return sendError(res, "Please log in first", 401);
    }

    // Token kon frontend baniyeche (iss) dekhe sei JWKS use koro.
    const issuer = decodeJwt(token).iss;
    const jwks = jwksByIssuer.get(issuer);

    if (!jwks) {
      return sendError(res, "Invalid or expired token. Please log in again", 401);
    }

    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: issuer,
    });

    const serverUser = await syncServerUser(payload);

    // Admin deactivate kore thakle login token thakleo dhukte parbe na.
    if (serverUser.isActive === false) {
      return sendError(
        res,
        "Your account has been deactivated. Please contact support.",
        403
      );
    }

    // Route gula req.user.userId / email / role use kore.
    // Role DB theke ashe, tai admin demote/promote sathe sathe kaj kore.
    req.user = {
      userId: serverUser.userId,
      email: payload.email,
      name: payload.name,
      role: serverUser.role,
    };
    return next();
  } catch (error) {
    return sendError(res, "Invalid or expired token. Please log in again", 401);
  }
}
