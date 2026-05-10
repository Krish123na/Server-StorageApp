import {model, Schema} from "mongoose";
import bcrypt from "bcrypt";

const userSchema = new Schema({
     name: {
          type: String,
          required: true,
          minLength: [3, "Name must be at least 3 characters long"],
     },
     email: {
          type: String,
          required: true,
          unique: true,
          match: [/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/, "Please fill a valid email address"],
     },
     password: {
          type: String,
          minLength: [4, "Password must be at least 4 characters long"],
     },
     rootDirId: {
          type: Schema.Types.ObjectId,
          ref: "Directory",
     },
     picture: {
          type: String,
          default: 'null image'
    },
},
{
     strict: "throw"
}
);

 userSchema.pre("save", async function(next) {
     if(!this.isModified("password"))
          return next();
     this.password = await bcrypt.hash(this.password, 12);
     next();
});

 userSchema.methods.comparePassword = async function(candidatePassword) {
     return await bcrypt.compare(candidatePassword, this.password);
}

const User = model("User", userSchema);

export default User;