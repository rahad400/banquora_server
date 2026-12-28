// This file handles catering services (view, filter, create, update, delete).
// Endpoints: GET /api/services, GET /api/services/:id, POST /api/services, PATCH /api/services/:id, DELETE /api/services/:id

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";
import { addRatingsToServices } from "../utils/ratings.js";

const servicesRouter = express.Router();

const ALLOWED_PRICE_TIERS = [12, 20, 32, 45];
const MIN_FILTER_PRICE = 10;
const MAX_FILTER_PRICE = 50;

// Helper 1: Escape regex special characters for safe search
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Helper 2: Validate MongoDB ObjectId string
function isValidObjectId(id) {
  return ObjectId.isValid(id) && String(new ObjectId(id)) === id;
}


// Helper 3: Menu item clean kori, dish photo imageUrl name-e save hobe.
function cleanMenuItems(menuItems) {
  if (!Array.isArray(menuItems)) return null;
  const cleanedItems = [];
  for (const item of menuItems) {
    if (!item || typeof item !== "object" || !String(item.name || "").trim()) {
      return null;
    }
    cleanedItems.push({
      name: String(item.name).trim(),
      description: String(item.description || item.shortDescription || "").trim(),
      category: String(item.category || "Main Course").trim(),
      imageUrl: String(item.imageUrl || item.photo || "").trim(),
    });
  }
  return cleanedItems;
}

// Route 1: List all services with optional filters -> GET /api/services
servicesRouter.get("/", async (req, res) => {
  try {
    // Step 1: Read query filters (category, minPrice, maxPrice from 10-50, search)
    const { category, minPrice, maxPrice, search } = req.query;

    // Step 2: Build simple MongoDB filter object using if statements
    const filter = {};

    if (category && category.trim()) {
      filter.category = category.trim();
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      const priceFilter = {};

      if (minPrice !== undefined && minPrice !== "") {
        const parsedMin = Number(minPrice);
        if (
          Number.isNaN(parsedMin) ||
          parsedMin < MIN_FILTER_PRICE ||
          parsedMin > MAX_FILTER_PRICE
        ) {
          return sendError(
            res,
            "minPrice must be a number between 10 and 50",
            400
          );
        }
        priceFilter.$gte = parsedMin;
      }

      if (maxPrice !== undefined && maxPrice !== "") {
        const parsedMax = Number(maxPrice);
        if (
          Number.isNaN(parsedMax) ||
          parsedMax < MIN_FILTER_PRICE ||
          parsedMax > MAX_FILTER_PRICE
        ) {
          return sendError(
            res,
            "maxPrice must be a number between 10 and 50",
            400
          );
        }
        priceFilter.$lte = parsedMax;
      }

      if (
        priceFilter.$gte !== undefined &&
        priceFilter.$lte !== undefined &&
        priceFilter.$gte > priceFilter.$lte
      ) {
        return sendError(
          res,
          "minPrice cannot be greater than maxPrice",
          400
        );
      }

      if (Object.keys(priceFilter).length > 0) {
        filter.pricePerPerson = priceFilter;
      }
    }

    if (search && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      filter.$or = [
        { serviceName: { $regex: safeSearch, $options: "i" } },
        { description: { $regex: safeSearch, $options: "i" } },
      ];
    }

    // Step 3: Fetch matching services from "services" collection
    const database = getDatabase();
    const servicesCollection = database.collection("services");
    const serviceList = await servicesCollection
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();

    // Step 4: Review theke rating bosiye return kori
    await addRatingsToServices(database, serviceList);
    return sendSuccess(res, serviceList, 200);
  } catch (error) {
    // Step 5: If error happens in catch, return { success: false, message: "..." }
    return sendError(res, "Failed to fetch services: " + error.message, 500);
  }
});

// Route 2: Get a single service by ID -> GET /api/services/:id
servicesRouter.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return sendError(res, "Invalid service ID", 400);
    }

    const database = getDatabase();
    const servicesCollection = database.collection("services");
    const service = await servicesCollection.findOne({ _id: new ObjectId(id) });

    if (!service) {
      return sendError(res, "Service not found", 404);
    }

    await addRatingsToServices(database, [service]);
    return sendSuccess(res, service, 200);
  } catch (error) {
    return sendError(res, "Failed to fetch service: " + error.message, 500);
  }
});

// Route 3: Create a new service -> POST /api/services (Manager / Admin)
servicesRouter.post(
  "/",
  checkLogin,
  checkRole(["manager", "admin"]),
  async (req, res) => {
    try {
      // Step 1: Read and validate required fields
      const {
        serviceName,
        category,
        pricePerPerson,
        minGuests,
        maxGuests,
        menuItems,
        imageUrl,
        description,
        isAvailable,
      } = req.body;

      if (!serviceName || !category || pricePerPerson === undefined) {
        return sendError(
          res,
          "serviceName, category, and pricePerPerson are required",
          400
        );
      }

      const parsedPrice = Number(pricePerPerson);
      if (!ALLOWED_PRICE_TIERS.includes(parsedPrice)) {
        return sendError(
          res,
          "pricePerPerson must be one of the standard tiers: 12, 20, 32, or 45",
          400
        );
      }

      const parsedMinGuests = minGuests !== undefined ? Number(minGuests) : 10;
      const parsedMaxGuests = maxGuests !== undefined ? Number(maxGuests) : 500;

      if (
        Number.isNaN(parsedMinGuests) ||
        Number.isNaN(parsedMaxGuests) ||
        parsedMinGuests < 1 ||
        parsedMinGuests > parsedMaxGuests
      ) {
        return sendError(
          res,
          "minGuests and maxGuests must be valid numbers with minGuests <= maxGuests",
          400
        );
      }

      const cleanedMenuItems = cleanMenuItems(menuItems ?? []);
      if (!cleanedMenuItems) {
        return sendError(res, "Each menu item must have a name", 400);
      }

      // Step 2: Build the new service document
      const newService = {
        serviceName: serviceName.trim(),
        category: category.trim(),
        pricePerPerson: parsedPrice,
        minGuests: parsedMinGuests,
        maxGuests: parsedMaxGuests,
        menuItems: cleanedMenuItems,
        imageUrl: imageUrl ? imageUrl.trim() : "",
        description: description ? description.trim() : "",
        isAvailable: isAvailable !== undefined ? Boolean(isAvailable) : true,
        managerId: req.user.userId,
        managerEmail: req.user.email,
        createdAt: new Date(),
      };

      // Step 3: Save in "services" collection
      const database = getDatabase();
      const servicesCollection = database.collection("services");
      const insertResult = await servicesCollection.insertOne(newService);

      const savedService = {
        ...newService,
        _id: insertResult.insertedId,
      };

      return sendSuccess(res, savedService, 201);
    } catch (error) {
      return sendError(res, "Failed to create service: " + error.message, 500);
    }
  }
);

// Route 4: Update an existing service -> PATCH /api/services/:id (Manager / Admin)
servicesRouter.patch(
  "/:id",
  checkLogin,
  checkRole(["manager", "admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!isValidObjectId(id)) {
        return sendError(res, "Invalid service ID", 400);
      }

      const database = getDatabase();
      const servicesCollection = database.collection("services");
      const existingService = await servicesCollection.findOne({
        _id: new ObjectId(id),
      });

      if (!existingService) {
        return sendError(res, "Service not found", 404);
      }

      // Owner check: manager shudhu nijer package edit korte parbe.
      // Admin sob package edit korte parbe.
      // String() diye compare, jate id string/ObjectId holeo mile.
      if (
        req.user.role === "manager" &&
        String(existingService.managerId) !== String(req.user.userId)
      ) {
        return sendError(
          res,
          "You can only edit your own packages",
          403
        );
      }

      // Step 1: Collect only valid provided fields
      const {
        serviceName,
        category,
        pricePerPerson,
        minGuests,
        maxGuests,
        menuItems,
        imageUrl,
        description,
        isAvailable,
      } = req.body;

      const updateFields = {};

      if (serviceName !== undefined) {
        if (!serviceName.trim()) {
          return sendError(res, "serviceName cannot be empty", 400);
        }
        updateFields.serviceName = serviceName.trim();
      }

      if (category !== undefined) {
        if (!category.trim()) {
          return sendError(res, "category cannot be empty", 400);
        }
        updateFields.category = category.trim();
      }

      if (pricePerPerson !== undefined) {
        const parsedPrice = Number(pricePerPerson);
        if (!ALLOWED_PRICE_TIERS.includes(parsedPrice)) {
          return sendError(
            res,
            "pricePerPerson must be one of the standard tiers: 12, 20, 32, or 45",
            400
          );
        }
        updateFields.pricePerPerson = parsedPrice;
      }

      const nextMinGuests =
        minGuests !== undefined ? Number(minGuests) : existingService.minGuests;
      const nextMaxGuests =
        maxGuests !== undefined ? Number(maxGuests) : existingService.maxGuests;

      if (minGuests !== undefined || maxGuests !== undefined) {
        if (
          Number.isNaN(nextMinGuests) ||
          Number.isNaN(nextMaxGuests) ||
          nextMinGuests < 1 ||
          nextMinGuests > nextMaxGuests
        ) {
          return sendError(
            res,
            "minGuests and maxGuests must be valid numbers with minGuests <= maxGuests",
            400
          );
        }
        updateFields.minGuests = nextMinGuests;
        updateFields.maxGuests = nextMaxGuests;
      }

      if (menuItems !== undefined) {
        const cleanedMenuItems = cleanMenuItems(menuItems);
        if (!cleanedMenuItems) {
          return sendError(res, "Each menu item must have a name", 400);
        }
        updateFields.menuItems = cleanedMenuItems;
      }

      if (imageUrl !== undefined) {
        updateFields.imageUrl = String(imageUrl).trim();
      }

      if (description !== undefined) {
        updateFields.description = String(description).trim();
      }

      if (isAvailable !== undefined) {
        updateFields.isAvailable = Boolean(isAvailable);
      }

      if (Object.keys(updateFields).length === 0) {
        return sendError(res, "No valid fields provided to update", 400);
      }

      // Step 2: Update the document and return the updated service
      const updatedService = await servicesCollection.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateFields },
        { returnDocument: "after" }
      );

      return sendSuccess(res, updatedService, 200);
    } catch (error) {
      return sendError(res, "Failed to update service: " + error.message, 500);
    }
  }
);

// Route 5: Delete a service -> DELETE /api/services/:id (Admin only)
servicesRouter.delete(
  "/:id",
  checkLogin,
  checkRole(["admin"]),
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!isValidObjectId(id)) {
        return sendError(res, "Invalid service ID", 400);
      }

      const database = getDatabase();
      const servicesCollection = database.collection("services");
      const deleteResult = await servicesCollection.deleteOne({
        _id: new ObjectId(id),
      });

      if (deleteResult.deletedCount === 0) {
        return sendError(res, "Service not found", 404);
      }

      return sendSuccess(res, { deletedId: id }, 200);
    } catch (error) {
      return sendError(res, "Failed to delete service: " + error.message, 500);
    }
  }
);

export default servicesRouter;
