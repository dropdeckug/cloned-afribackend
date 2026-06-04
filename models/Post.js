const mongoose = require("mongoose");

const postSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    text: {
      type: String,
      trim: true
    },

    images: [
      {
        type: String 
      }
    ],

    video: {
      type: String 
    },

    views: {
      type: Number,
      default: 0
    },

    viewedBy: [ 
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }
   ],

    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ],

    stars: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ], 

    hashtags: [
      {
        type: String,
        trim: true,
        lowercase: true, 
        index: true
      }
    ], 
    mentions: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }
    ]
  },
  { timestamps: true }
);


module.exports = mongoose.model("Post", postSchema);

