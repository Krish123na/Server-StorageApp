import mongoose from "mongoose";

await mongoose.connect("mongodb://localhost:27017/storageApp");
console.log("Mongoose connected");