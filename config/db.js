import mongoose from "mongoose";

export async function connectDB() {
  const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/storageApp";
  try {
    await mongoose.connect(uri);
    console.log("Mongoose connected");
  } catch (err) {
    console.error("Mongoose connection error:", err);
    process.exit(1);
  }
}

process.on("SIGINT", async () => {
  await mongoose.disconnect();
  console.log("Mongoose Disconnected!");
  process.exit(0);
});
