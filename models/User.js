const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  fullName: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
  type: String,
  required: function () {
    return this.authProvider === "local";
  }
},
 googleId: {
  type: String,
  default: null
},
authProvider: {
  type: String,
  enum: ["local", "google"],
  default: "local"
}, 
  country: {
    type: String,
    required: true,
  },
  dob: {
    type: Date,
    required: true,
  },
  profilePicture: {
    type: String,
    default: "/uploads/images/africa.png"
  },
  bio: {
    type: String,
    default: ""
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  followers: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    }
  ],
  following: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
  }
],
 fcmToken: {
  type: String,
  default: null
}, 
 lastActiveAt: {
    type: Date,
    default: Date.now
  },
  isOnline: {
    type: Boolean,
    default: false
  }, 
  totalLikes: {
  type: Number,
  default: 0
},
totalStars: {
  type: Number,
  default: 0
},
interests: {
  type: [String],
  default: []
},
phone: {
  type: String,
  default: ""
},  
contact: {
  type: String,
  default: ""
},
profession: {
  type: String,
  default: ""
},
africaIn: {
  type: String,
  default: ""
},
website: {
  type: String,
  default: ""
},
socials: {
  instagram: { type: String, default: "" },
  facebook:  { type: String, default: "" },
  x:         { type: String, default: "" },
  tiktok:    { type: String, default: "" },
  youtube:   { type: String, default: "" },
  linkedin:  { type: String, default: "" },
  snapchat:  { type: String, default: "" },
  threads:   { type: String, default: "" }
},
blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
blockedBy:    [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
resetPasswordToken: {
  type: String
},
resetPasswordExpires: {
  type: Date
},
  createdAt: {
    type: Date,
    default: Date.now,
  },
});


module.exports = mongoose.model("User", userSchema);




