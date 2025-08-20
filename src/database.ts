import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    id: Number,
    first_name: String,
    username: String,
});

const fileSchema = new mongoose.Schema({
    id: Number,
    fileId: String,
});

export const User = mongoose.model("User", userSchema);
export const File = mongoose.model("File", fileSchema);
