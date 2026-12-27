// This file handles the BANQUORA AI catering assistant.
// Endpoint:
//   POST /api/ai/chat
//   Frontend sends: { message, eventType, guests, budget, preferences }
//   (only message is required, the rest help better recommendations)
//
// Important rules:
//   - AI recommends only real packages from our database
//   - AI must never invent a price, package, or availability
//   - Payment rule: full payment only after the event is completed
//   - Gemini key stays in server .env: GEMINI_API_KEY
//   - If Gemini is not configured or fails, we still answer with a
//     simple database-based recommendation (demo never breaks)

import express from "express";
import { getDatabase } from "../db.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";

const aiRouter = express.Router();

// ------------------------------------------------------------
// Helper: pick suitable packages from real database data.
// Step 1: Start with available packages only
// Step 2: If guests given, package guest range must fit
// Step 3: If budget given, price x guests must fit the budget
// Step 4: Cheapest first, maximum 3 recommendations
// ------------------------------------------------------------
function pickSuitablePackages(serviceList, guests, budget) {
  let suitableList = serviceList;

  if (guests) {
    suitableList = suitableList.filter(function (service) {
      const minGuests = service.minGuests || 1;
      const maxGuests = service.maxGuests || 100000;
      return guests >= minGuests && guests <= maxGuests;
    });
  }

  if (budget && guests) {
    suitableList = suitableList.filter(function (service) {
      return service.pricePerPerson * guests <= budget;
    });
  }

  suitableList.sort(function (a, b) {
    return a.pricePerPerson - b.pricePerPerson;
  });

  return suitableList.slice(0, 3);
}

// ------------------------------------------------------------
// Helper: simple answer without Gemini.
// Used when the key is missing or Gemini request fails.
// ------------------------------------------------------------
function makeFallbackAnswer(recommendedList, guests) {
  if (recommendedList.length === 0) {
    return (
      "I could not find a package that fits your budget and guest count yet. " +
      "Please try a higher budget or browse all catering packages. " +
      "Remember: you pay the full amount only after your event is completed."
    );
  }

  let answer = "Here are suitable packages for you:\n";

  for (const service of recommendedList) {
    answer = answer + "- " + service.serviceName;
    answer = answer + " (" + service.category + ")";
    answer = answer + " - $" + service.pricePerPerson + " per person";

    if (guests) {
      answer =
        answer +
        ", total $" +
        service.pricePerPerson * guests +
        " for " +
        guests +
        " guests";
    }

    answer = answer + "\n";
  }

  answer =
    answer +
    "You pay the full amount only after your event is completed. " +
    "No advance payment is needed.";

  return answer;
}

// ------------------------------------------------------------
// POST /api/ai/chat
// Step 1: Check the message
// Step 2: Load real available packages from the database
// Step 3: Pick suitable packages by guests and budget
// Step 4: Ask Gemini with real package data + strict rules
// Step 5: If Gemini fails, send the simple fallback answer
// ------------------------------------------------------------
aiRouter.post("/chat", async (req, res) => {
  try {
    const { message, eventType, guests, budget, preferences } = req.body;

    // Step 1: message is required, keep it a sane size
    if (!message || message.trim() === "") {
      return sendError(res, "Message is required.", 400);
    }

    if (message.length > 1000) {
      return sendError(res, "Message is too long. Please keep it shorter.", 400);
    }

    const guestCount = guests ? Number(guests) : null;
    const budgetAmount = budget ? Number(budget) : null;

    const db = getDatabase();

    // Step 2: real packages only, available ones, maximum 20 for the prompt
    const serviceList = await db
      .collection("services")
      .find({ isAvailable: { $ne: false } })
      .limit(20)
      .toArray();

    // Step 3: suitable packages for this customer
    const recommendedList = pickSuitablePackages(
      serviceList,
      guestCount,
      budgetAmount
    );

    // Small package summary for the frontend cards
    const recommendedPackages = recommendedList.map(function (service) {
      return {
        _id: service._id,
        serviceName: service.serviceName,
        category: service.category,
        pricePerPerson: service.pricePerPerson,
        minGuests: service.minGuests,
        maxGuests: service.maxGuests,
        imageUrl: service.imageUrl || "",
        totalForGuests: guestCount
          ? service.pricePerPerson * guestCount
          : null,
      };
    });

    // Step 4: Gemini answer when the key exists
    const geminiApiKey = process.env.GEMINI_API_KEY;

    if (!geminiApiKey) {
      return sendSuccess(res, {
        reply: makeFallbackAnswer(recommendedList, guestCount),
        recommendedPackages: recommendedPackages,
        source: "database",
      });
    }

    // Real package data as plain text for Gemini
    let packageText = "No packages are available right now.";
    if (serviceList.length > 0) {
      packageText = serviceList
        .map(function (service) {
          return (
            "- " +
            service.serviceName +
            " | Category: " +
            service.category +
            " | $" +
            service.pricePerPerson +
            " per person | Guests: " +
            (service.minGuests || "-") +
            "-" +
            (service.maxGuests || "-") +
            " | " +
            (service.description || "")
          );
        })
        .join("\n");
    }

    const prompt =
      "You are the BANQUORA catering assistant. BANQUORA is a premium catering platform.\n" +
      "Rules you must follow:\n" +
      "1. Recommend only packages from the list below. Never invent a package, price, menu, or availability.\n" +
      "2. Prices are in USD per person. Total = price per person x guest count. Show the total when guest count is known.\n" +
      "3. Payment rule: customer pays the full amount only after the event is completed. No advance, no partial payment, no quotation or negotiation.\n" +
      "4. Booking flow: customer books a package, manager confirms, preparation, event in progress, completed, then payment.\n" +
      "5. Keep the answer short, friendly, and clear. If no package fits, say so honestly and suggest browsing all packages.\n" +
      "6. Do not mention any payment gateway name.\n\n" +
      "Available packages:\n" +
      packageText +
      "\n\nCustomer details:\n" +
      "Event type: " + (eventType || "not given") + "\n" +
      "Guests: " + (guestCount || "not given") + "\n" +
      "Budget USD: " + (budgetAmount || "not given") + "\n" +
      "Preferences: " + (preferences || "not given") + "\n" +
      "Customer message: " + message.trim();

    const geminiModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const geminiUrl =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      geminiModel +
      ":generateContent";

    const geminiResponse = await fetch(geminiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

    // Step 5: Gemini problem -> fallback answer, never a dead chat
    if (!geminiResponse.ok) {
      console.error("Gemini request failed:", geminiResponse.status);
      return sendSuccess(res, {
        reply: makeFallbackAnswer(recommendedList, guestCount),
        recommendedPackages: recommendedPackages,
        source: "database",
      });
    }

    const geminiData = await geminiResponse.json();

    let replyText = "";
    if (
      geminiData.candidates &&
      geminiData.candidates[0] &&
      geminiData.candidates[0].content &&
      geminiData.candidates[0].content.parts
    ) {
      for (const part of geminiData.candidates[0].content.parts) {
        if (part.text) {
          replyText = replyText + part.text;
        }
      }
    }

    if (replyText.trim() === "") {
      return sendSuccess(res, {
        reply: makeFallbackAnswer(recommendedList, guestCount),
        recommendedPackages: recommendedPackages,
        source: "database",
      });
    }

    return sendSuccess(res, {
      reply: replyText.trim(),
      recommendedPackages: recommendedPackages,
      source: "gemini",
    });
  } catch (error) {
    console.error("AI chat error:", error);
    return sendError(
      res,
      "Assistant is unavailable right now. Please try again.",
      500
    );
  }
});

export default aiRouter;
