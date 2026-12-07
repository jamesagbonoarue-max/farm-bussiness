import Livestock from "../models/livestock.js";
import { deleteCloudinaryImage, uploadImageToCloudinary } from "../config/cloudinery.js";

const LIVESTOCK_TYPES = new Set(["cow", "goat", "sheep", "chicken", "turkey", "pig"]);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseNonNegativeNumber(value) {
  if ((typeof value !== "string" && typeof value !== "number") || String(value).trim() === "") {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export const getAllLivestock = async (req, res) => {
  const { search, type, limit: limitQuery = "9", page: pageQuery = "1" } = req.query;
  if (
    typeof limitQuery !== "string" ||
    !/^\d+$/.test(limitQuery) ||
    typeof pageQuery !== "string" ||
    !/^\d+$/.test(pageQuery)
  ) {
    return res.status(400).json({ message: "limit and page must be positive integers." });
  }
  const limitValue = Number(limitQuery);
  const page = Number(pageQuery);
  if (!Number.isInteger(limitValue) || limitValue < 1 || !Number.isInteger(page) || page < 1) {
    return res.status(400).json({ message: "limit and page must be positive integers." });
  }
  if (!Number.isSafeInteger((page - 1) * Math.min(limitValue, 100))) {
    return res.status(400).json({ message: "Requested page is out of range." });
  }
  if (search !== undefined && (typeof search !== "string" || search.length > 100)) {
    return res.status(400).json({ message: "search must be at most 100 characters." });
  }
  if (type !== undefined && (typeof type !== "string" || !LIVESTOCK_TYPES.has(type))) {
    return res.status(400).json({ message: "Invalid livestock type." });
  }

  const limit = Math.min(limitValue, 100);
  const query = req.user?.role === "admin" ? {} : { available: true };
  if (type) query.type = type;
  if (search?.trim()) query.name = { $regex: escapeRegex(search.trim()), $options: "i" };

  try {
    const [items, total] = await Promise.all([
      Livestock.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Livestock.countDocuments(query),
    ]);
    return res.status(200).json({ items, total });
  } catch (error) {
    console.error(`Livestock listing failed (${error.name})`);
    return res.status(500).json({ message: "Unable to load livestock listings." });
  }
}

export const getLivestockById = async (req, res) => {
    try{
      const user=await Livestock.findById(req.params.id);
      if(!user) return res.status(404).json({message:"Livestock not found"});
      const relatedLivestock=await Livestock.find({type:user.type,_id:{$ne:user._id},available:true}).limit(4);
      res.status(200).json({user,relatedLivestock});
    }catch(error){
      res.status(500).json({ message: error.message });
    }
}

export const createLivestock = async (req, res) => {
  const { name, type, price, weight, description, available } = req.body;
  const numericPrice = parseNonNegativeNumber(price);
  const numericWeight = parseNonNegativeNumber(weight);
  const validTypes = ["cow", "goat", "sheep", "chicken", "turkey", "pig"];
  if (
    typeof name !== "string" ||
    !name.trim() ||
    !validTypes.includes(type) ||
    numericPrice === null ||
    numericWeight === null ||
    typeof description !== "string" ||
    !description.trim()
  ) {
    return res.status(400).json({ message: "Enter a name, valid type, price, weight, and description." });
  }
  if (!req.file) return res.status(400).json({ message: "Choose a livestock image." });

  let uploadedImage;
  try {
    uploadedImage = await uploadImageToCloudinary(req.file);
  } catch (error) {
    console.error(`Livestock image upload failed (${error.name})`);
    return res.status(502).json({ message: "Image upload failed. Please try again." });
  }

  try {
    const item = await Livestock.create({
      name: name.trim(),
      type,
      price: numericPrice,
      weight: numericWeight,
      description: description.trim(),
      image: uploadedImage.image,
      imagePublicId: uploadedImage.imagePublicId,
      available: available !== "false",
    });
    return res.status(201).json(item);
  } catch (error) {
    try {
      await deleteCloudinaryImage(uploadedImage.imagePublicId);
    } catch (cleanupError) {
      console.error(`Livestock image cleanup failed (${cleanupError.name})`);
    }
    console.error(`Livestock creation failed (${error.name})`);
    return res.status(error.name === "ValidationError" ? 400 : 500).json({
      message: error.name === "ValidationError" ? "Invalid livestock data." : "Unable to create livestock listing.",
    });
  }
}

export const updateLivestock = async (req, res) => {
  const { name, type, price, weight, description, available } = req.body;
  const numericPrice = parseNonNegativeNumber(price);
  const numericWeight = parseNonNegativeNumber(weight);
  const validTypes = ["cow", "goat", "sheep", "chicken", "turkey", "pig"];
  if (
    typeof name !== "string" ||
    !name.trim() ||
    !validTypes.includes(type) ||
    numericPrice === null ||
    numericWeight === null ||
    typeof description !== "string" ||
    !description.trim()
  ) {
    return res.status(400).json({ message: "Enter a name, valid type, price, weight, and description." });
  }

  let item;
  try {
    item = await Livestock.findById(req.params.id);
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: "Invalid livestock id." });
    console.error(`Livestock lookup failed (${error.name})`);
    return res.status(500).json({ message: "Unable to load livestock listing." });
  }
  if (!item) return res.status(404).json({ message: "Livestock not found." });

  let uploadedImage;
  if (req.file) {
    try {
      uploadedImage = await uploadImageToCloudinary(req.file);
    } catch (error) {
      console.error(`Livestock image upload failed (${error.name})`);
      return res.status(502).json({ message: "Image upload failed. Please try again." });
    }
  }

  const oldImagePublicId = item.imagePublicId;
  item.name = name.trim();
  item.type = type;
  item.price = numericPrice;
  item.weight = numericWeight;
  item.description = description.trim();
  item.available = available !== "false";
  if (uploadedImage) {
    item.image = uploadedImage.image;
    item.imagePublicId = uploadedImage.imagePublicId;
  }

  try {
    await item.save();
  } catch (error) {
    if (uploadedImage) {
      try {
        await deleteCloudinaryImage(uploadedImage.imagePublicId);
      } catch (cleanupError) {
        console.error(`Livestock image cleanup failed (${cleanupError.name})`);
      }
    }
    console.error(`Livestock update failed (${error.name})`);
    return res.status(error.name === "ValidationError" ? 400 : 500).json({
      message: error.name === "ValidationError" ? "Invalid livestock data." : "Unable to update livestock listing.",
    });
  }

  if (uploadedImage && oldImagePublicId) {
    try {
      await deleteCloudinaryImage(oldImagePublicId);
    } catch (error) {
      console.error(`Previous livestock image cleanup failed (${error.name})`);
    }
  }
  return res.status(200).json(item);
}

export const deleteLivestock = async (req, res) => {
  try {
    const item = await Livestock.findById(req.params.id);
    if (!item) return res.status(404).json({ message: "Livestock not found." });
    await item.deleteOne();
    if (item.imagePublicId) {
      try {
        await deleteCloudinaryImage(item.imagePublicId);
      } catch (error) {
        console.error(`Livestock image cleanup failed (${error.name})`);
      }
    }
    return res.status(200).json({ message: "Livestock deleted successfully." });
  } catch (error) {
    if (error.name === "CastError") return res.status(400).json({ message: "Invalid livestock id." });
    console.error(`Livestock deletion failed (${error.name})`);
    return res.status(500).json({ message: "Unable to delete livestock listing." });
  }
}
