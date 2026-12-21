import mongoose from "mongoose";
import User from "./models/user.model.js";

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("DB connected"))
  .then(() => User.findOne({ role: "SUPER_ADMIN" }))
  .then(user => {
    if (user) console.log("SUPER_ADMIN exists:", user.email, user.role, "status:", user.status);
    else console.log("No SUPER_ADMIN found — bootstrap needs fresh start or user creation");
    process.exit(0);
  })
  .catch(err => { console.error(err); process.exit(1); });