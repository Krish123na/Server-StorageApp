import mongoose from "mongoose";

export async function connectDB() {
  try {
    await mongoose.connect("mongodb://localhost:27017/storageApp");
    
    console.log("Mongoose connected");
  } catch (err) {
    console.log("Mongoose connection error:", err);
    process.exit(1);
  }
}

process.on("SIGINT", async () => {
  await mongoose.disconnect();
  console.log("Mongoose Disconnected!");
  process.exit(0);
});
