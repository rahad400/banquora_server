// This file handles catering event categories (Wedding, Corporate, Birthday, etc.).
// Endpoints:
//   GET    /api/categories       -> everyone can see the category list
//   POST   /api/categories       -> admin adds a new category
//   PATCH  /api/categories/:id   -> admin updates a category
//   DELETE /api/categories/:id   -> admin deletes a category

import express from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../db.js";
import { checkLogin } from "../middleware/checkLogin.js";
import { checkRole } from "../middleware/checkRole.js";
import { sendSuccess, sendError } from "../utils/sendResponse.js";

const categoriesRouter = express.Router();

// Small helper: turn "Family Gathering" into "family-gathering"
function makeSlug(name) {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

// ------------------------------------------------------------
// Default categories: packages already use these 5 names, so the
// categories collection should never stay empty. If it is empty
// (first run), we save these 5 once. Admin can edit them later.
// ------------------------------------------------------------
const DEFAULT_CATEGORIES = [
  {
    name: "Wedding",
    description: "Elegant wedding banquets and receptions.",
    imageUrl: "https://i.ibb.co/pj0pm9fr/360a810fcd68.webp",
  },
  {
    name: "Corporate",
    description: "Business lunches, conferences and gala dinners.",
    imageUrl: "https://i.ibb.co/pBvRYd1Y/739ffd0afbe2.webp",
  },
  {
    name: "Birthday",
    description: "Joyful birthday parties for every age.",
    imageUrl: "https://i.ibb.co/YF9LVHwy/9737543ea5e8.webp",
  },
  {
    name: "Outdoor",
    description: "Garden, rooftop and open-air celebrations.",
    imageUrl: "https://i.ibb.co/9mFfVX53/ac2923b2ac7d.webp",
  },
  {
    name: "Family",
    description: "Warm family dinners and holiday gatherings.",
    imageUrl: "https://i.ibb.co/Q784n8Py/dcdbfa1e97bd.webp",
  },
];

// Save the 5 default categories only when the collection is empty.
async function seedDefaultCategories(db) {
  const total = await db.collection("categories").countDocuments();
  if (total > 0) return;

  const now = new Date();
  const docs = DEFAULT_CATEGORIES.map(function (category) {
    return {
      name: category.name,
      slug: makeSlug(category.name),
      description: category.description,
      imageUrl: category.imageUrl,
      createdAt: now,
      updatedAt: now,
    };
  });
  await db.collection("categories").insertMany(docs);
}


// ------------------------------------------------------------
// GET /api/categories
// Step 1: Read all categories from the "categories" collection
// Step 2: Sort by name A to Z
// Step 3: Send the list
// ------------------------------------------------------------
categoriesRouter.get("/", async (req, res) => {
  try {
    const db = getDatabase();

    // First run-e collection khali thakle 5ta default category bosbe.
    await seedDefaultCategories(db);

    const categoryList = await db
      .collection("categories")
      .find({})
      .sort({ name: 1 })
      .toArray();

    return sendSuccess(res, categoryList);
  } catch (error) {
    console.error("Get categories error:", error);
    return sendError(res, "Could not load categories. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// POST /api/categories  (admin only)
// Step 1: Check the name came from the frontend
// Step 2: Check no category with the same name already exists
// Step 3: Save the new category
// ------------------------------------------------------------
categoriesRouter.post("/", checkLogin, checkRole(["admin"]), async (req, res) => {
  try {
    const { name, description, imageUrl } = req.body;

    // Step 1: name is required
    if (!name || name.trim() === "") {
      return sendError(res, "Category name is required.", 400);
    }

    const db = getDatabase();
    const cleanName = name.trim();
    const slug = makeSlug(cleanName);

    // Step 2: same slug means same category, do not save twice
    const existingCategory = await db
      .collection("categories")
      .findOne({ slug: slug });

    if (existingCategory) {
      return sendError(res, "This category already exists.", 400);
    }

    // Step 3: save
    const newCategory = {
      name: cleanName,
      slug: slug,
      description: description ? description.trim() : "",
      imageUrl: imageUrl ? imageUrl.trim() : "",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("categories").insertOne(newCategory);
    newCategory._id = result.insertedId;

    return sendSuccess(res, newCategory, 201);
  } catch (error) {
    console.error("Create category error:", error);
    return sendError(res, "Could not create category. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// PATCH /api/categories/:id  (admin only)
// Step 1: Check the id is a valid MongoDB id
// Step 2: Collect only the fields the admin sent
// Step 3: If name changes, check the new name is not taken
// Step 4: Update the category
// ------------------------------------------------------------
categoriesRouter.patch("/:id", checkLogin, checkRole(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, imageUrl } = req.body;

    // Step 1: valid id?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid category id.", 400);
    }

    const db = getDatabase();
    const updateFields = { updatedAt: new Date() };

    // Step 2 + 3: name update needs a duplicate check
    if (name !== undefined) {
      if (name.trim() === "") {
        return sendError(res, "Category name cannot be empty.", 400);
      }

      const cleanName = name.trim();
      const slug = makeSlug(cleanName);

      const sameSlugCategory = await db
        .collection("categories")
        .findOne({ slug: slug });

      if (sameSlugCategory && sameSlugCategory._id.toString() !== id) {
        return sendError(res, "This category already exists.", 400);
      }

      updateFields.name = cleanName;
      updateFields.slug = slug;
    }

    if (description !== undefined) {
      updateFields.description = description.trim();
    }

    if (imageUrl !== undefined) {
      updateFields.imageUrl = imageUrl.trim();
    }

    // Step 4: update and return the fresh category
    const updatedCategory = await db
      .collection("categories")
      .findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateFields },
        { returnDocument: "after" }
      );

    if (!updatedCategory) {
      return sendError(res, "Category not found.", 404);
    }

    return sendSuccess(res, updatedCategory);
  } catch (error) {
    console.error("Update category error:", error);
    return sendError(res, "Could not update category. Please try again.", 500);
  }
});

// ------------------------------------------------------------
// DELETE /api/categories/:id  (admin only)
// Step 1: Check the id is a valid MongoDB id
// Step 2: Delete the category
// Note: old services keep their category name text,
// so deleting a category does not break old packages.
// ------------------------------------------------------------
categoriesRouter.delete("/:id", checkLogin, checkRole(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;

    // Step 1: valid id?
    if (!ObjectId.isValid(id)) {
      return sendError(res, "Invalid category id.", 400);
    }

    const db = getDatabase();

    // Step 2: delete
    const result = await db
      .collection("categories")
      .deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return sendError(res, "Category not found.", 404);
    }

    return sendSuccess(res, { message: "Category deleted successfully." });
  } catch (error) {
    console.error("Delete category error:", error);
    return sendError(res, "Could not delete category. Please try again.", 500);
  }
});

export default categoriesRouter;
