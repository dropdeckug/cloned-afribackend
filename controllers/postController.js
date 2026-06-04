const Post = require("../models/Post");
const Poll = require("../models/Poll");
const Comment = require("../models/Comment");
const Notification = require("../models/Notification");
const { sendPushNotification } = require("./notificationController");
const User = require("../models/User");
const { logActivity } = require("./userActivityController");
const { handleMentions } = require("../utils/mentionHelper");

// CREATE POST
exports.createPost = async (req, res) => {
  try {
    const { text } = req.body;

    const images = [];
    let video = null;

    if (req.files) {
      // If using upload.array()
      req.files.forEach(file => {
        if (file.mimetype.startsWith("image/")) {
          images.push(file.path); // Cloudinary URL
        }

        if (file.mimetype.startsWith("video/")) {
          video = file.path; // Cloudinary URL
        }
      });
    }

    if (!text && images.length === 0 && !video) {
      return res.status(400).json({ message: "Post cannot be empty" });
    }

    // Extract hashtags from post text
    const hashtagRegex = /#(\w+)/g;
    const hashtags = [];
    let match;
    if (text) {
    while ((match = hashtagRegex.exec(text)) !== null) {
    hashtags.push(match[1].toLowerCase());
     }
   }

    const post = await Post.create({
      user: req.user.id,
      text,
      images,
      video, 
      hashtags
    });

    await post.populate("user", "username fullName profilePicture country isVerified");

    // ===== LOG POST ACTIVITY =====
    await logActivity(req.user.id, "post", post._id);

    // HANDLE MENTIONS
    const mentions = await handleMentions(text, req.user.id, "post", post._id);

    post.mentions = mentions;
    await post.save();

    await post.populate("mentions", "username fullName profilePicture");

    res.status(201).json(post);

  } catch (err) {
    console.error("CREATE POST ERROR:", err);
    res.status(500).json({ message: "Failed to create post" });
  }
};




exports.createComment = async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);

    const comment = await Comment.create({
      post: post._id,
      user: req.user.id,
      text: req.body.text
    });

    // HANDLE MENTIONS IN COMMENT
    const mentions =  await handleMentions(req.body.text, req.user.id, "comment", comment._id);

    comment.mentions = mentions;
    await comment.save();

    await comment.populate("mentions", "username fullName profilePicture");

    // LOG COMMENT ACTIVITY
    await logActivity(req.user.id, "comment", comment._id);

    // NOTIFICATION
    if (post.user.toString() !== req.user.toString()) {
      await Notification.create({
        recipient: post.user,
        sender: req.user,
        type: "comment",
        post: post._id,
        comment: comment._id
      });
    }

    res.status(201).json(comment);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};



exports.getFeed = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const currentUser = await User.findById(req.user.id)
   .select('interests following blockedUsers blockedBy');

    const userInterests = currentUser?.interests || [];
    const followingIds = currentUser?.following || [];

  // BLOCK FILTER
   const hiddenUsers = [
  ...(currentUser.blockedUsers || []),
  ...(currentUser.blockedBy || [])
];

    // ===============================
    // FETCH POSTS (RELAXED)
    // ===============================
     const followingPosts = await Post.find({
      user: { $in: followingIds, $ne: req.user.id, $nin: hiddenUsers },
      createdAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } // 90 DAYS
    })
      .sort({ createdAt: -1 })
      .limit(300)
      .populate("user", "username fullName profilePicture country isVerified followers")
      .populate("mentions", "username fullName profilePicture");

      const explorePosts = await Post.find({
      user: { $nin: [...followingIds, req.user.id, ...hiddenUsers] },
      createdAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } // 90 DAYS
    })
      .sort({ createdAt: -1 })
      .limit(500)
      .populate("user", "username fullName profilePicture country isVerified followers")
      .populate("mentions", "username fullName profilePicture");

    const allPosts = [...followingPosts, ...explorePosts];

   // ===============================
  // FETCH POLLS (FOLLOWING + DISCOVERY)
  // ===============================
  const followingPolls = await Poll.find({
  user: { $in: followingIds, $nin: hiddenUsers },
  createdAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) }
  })
  .sort({ createdAt: -1 })
  .limit(200)
  .populate("user", "username fullName profilePicture country isVerified followers");

  const explorePolls = await Poll.find({
  user: { $nin: [...followingIds, ...hiddenUsers] },
  createdAt: { $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) }
  })
  .sort({ createdAt: -1 })
  .limit(300)
  .populate("user", "username fullName profilePicture country isVerified followers");

   const allPolls = [...followingPolls, ...explorePolls];

    // ===============================
    // SCORE POSTS
    // ===============================
    const scoredPosts = await Promise.all(
      allPosts.map(async (post) => {

        const commentCount = await Comment.countDocuments({ post: post._id });

        const likes = post.likes.length;
        const stars = post.stars.length;
        const views = post.views || 0;

        const hoursAgo = (Date.now() - new Date(post.createdAt)) / (1000 * 60 * 60);

        // INTEREST BOOST
        let interestBoost = 0;
        if (post.hashtags) {
          post.hashtags.forEach(tag => {
            if (userInterests.includes(tag)) interestBoost += 10;
          });
        }

        // FOLLOWING BOOST
        const isFollowing = followingIds.some(id =>
          id.toString() === post.user._id.toString()
        );
        let followingBoost = isFollowing ? 8 : 0;

        // VIDEO BOOST
        let videoBoost = post.video ? 6 : 0;

        // FRESH BOOST (LESS AGGRESSIVE)
        let freshBoost = 0;
        if (hoursAgo < 1) freshBoost = 50;
        else if (hoursAgo < 6) freshBoost = 30;
        else if (hoursAgo < 24) freshBoost = 15;

        // LOW ENGAGEMENT BOOST
        let lowEngagementBoost = 0;
        if (likes < 5 && commentCount < 3) {
          lowEngagementBoost = 20;
        }

        // SMALL CREATOR BOOST
        const followerCount = post.user.followers?.length || 0;
        let newUserBoost = followerCount < 50 ? 20 : 0;

        // RANDOM BOOST
        let randomBoost = Math.random() * 5;

        const score =
          (likes * 1) +
          (stars * 1.5) +
          (commentCount * 1.5) +
          (views * 0.5) +
          interestBoost +
          followingBoost +
          videoBoost +
          freshBoost +
          lowEngagementBoost +
          newUserBoost +
          randomBoost -
          (hoursAgo * 0.2); // slower decay

        return {
          ...post.toObject(),
          commentCount,
          score
        };
      })
    );

    // ===============================
    // SORT
    // ===============================
    scoredPosts.sort((a, b) => b.score - a.score);
    
    // ===============================
   // SCORE POLLS
  // ===============================
  const scoredPolls = allPolls.map(poll => {
  const totalVotes = poll.options?.reduce((s, o) => s + (o.votes || 0), 0);
  const reactionCount = poll.reactions?.length || 0;

  const hoursAgo = (Date.now() - new Date(poll.createdAt)) / (1000 * 60 * 60);

// REACTION BOOST (VERY IMPORTANT)
let reactionBoost = 0;

if (reactionCount > 0) {
  reactionBoost = reactionCount * 1.2;
}

// EXTRA VIRAL BOOST (if reactions are high)
if (reactionCount > 20) {
  reactionBoost += 15;
}     

  // INTEREST BOOST
  let interestBoost = 0;
  if (poll.question) {
    userInterests.forEach(tag => {
      if (poll.question.toLowerCase().includes(tag)) {
        interestBoost += 8;
      }
    });
  }

  // FOLLOWING BOOST
  const isFollowing = followingIds.some(id =>
    id.toString() === poll.user._id.toString()
  );
  let followingBoost = isFollowing ? 10 : 0;

  // FRESH BOOST
  let freshBoost = 0;
  if (hoursAgo < 1) freshBoost = 40;
  else if (hoursAgo < 6) freshBoost = 25;
  else if (hoursAgo < 24) freshBoost = 12;

  // LOW ENGAGEMENT BOOST (GIVES NEW POLLS CHANCE)
  let lowEngagementBoost = totalVotes < 5 ? 25 : 0;

  // SMALL CREATOR BOOST
  const followerCount = poll.user.followers?.length || 0;
  let newUserBoost = followerCount < 50 ? 20 : 0;

  // RANDOM BOOST
  let randomBoost = Math.random() * 5;

  const score =
    (totalVotes * 2) +
    (reactionCount * 1.2) +
    interestBoost +
    followingBoost +
    freshBoost +
    lowEngagementBoost +
    newUserBoost +
    reactionBoost +     
    randomBoost -
    (hoursAgo * 0.2);

  return {
    ...poll.toObject(),
    type: "poll",
    score
  };
});

// SORT POLLS
scoredPolls.sort((a, b) => b.score - a.score);
    
    // ===============================
    // LIGHT DIVERSITY (NOT STRICT)
    // ===============================
    const creatorCount = {};
    const finalFeed = [];

    for (let post of scoredPosts) {
      const uid = post.user._id.toString();
      creatorCount[uid] = creatorCount[uid] || 0;

      // Allow up to 5 posts per creator 
      if (creatorCount[uid] < 5) {
        finalFeed.push(post);
        creatorCount[uid]++;
      }
    }

   
 // ===============================
// MIX POSTS + POLLS (SAFE)
// ===============================
const mixedFeed = [];
let postIndex = 0;
let pollIndex = 0;

while (postIndex < finalFeed.length) {

  // Add 4 posts
  for (let i = 0; i < 4 && postIndex < finalFeed.length; i++) {
    const post = finalFeed[postIndex++];
    if (post && post.user) {
      mixedFeed.push(post);
    }
  }

  // Add 1 poll (SAFE CHECK)
  while (pollIndex < scoredPolls.length) {
    const poll = scoredPolls[pollIndex++];
    
    if (
      poll &&
      poll.user &&
      poll.options &&
      Array.isArray(poll.options)
    ) {
      mixedFeed.push(poll);
      break; // only 1 poll per cycle
    }
  }
}

// ===============================
// FINAL CLEAN
// ===============================
const cleanFeed = mixedFeed.filter(item => item && item.user);

// ===============================
// PAGINATION
// ===============================
const paginatedFeed = cleanFeed.slice(skip, skip + limit);

res.json({
  posts: paginatedFeed,
  page,
  hasMore: cleanFeed.length > skip + limit
});
    

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch feed" });
  }
};
  



exports.getPostsByUser = async (req, res) => {
  try {
    const userId = req.params.userId;

    if (!userId) {
      return res.status(400).json({ message: "User ID required" });
    }

    const posts = await Post.find({ user: userId })
      .populate("user", "username fullName profilePicture country  isVerified")
      .populate("mentions", "username fullName profilePicture")
      .sort({ createdAt: -1 });

    const postsWithCommentCount = await Promise.all(
      posts.map(async post => {
        const commentCount = await Comment.countDocuments({ post: post._id });
        return { ...post.toObject(), commentCount };
      })
    );

    res.status(200).json({ posts: postsWithCommentCount });
  } catch (err) {
    console.error("GET USER POSTS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch user posts" });
  }
};




// LIKE / UNLIKE POST
exports.likePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found" });

    const userId = req.user.id;
    const index = post.likes.indexOf(userId);

    if (index === -1) {
      post.likes.push(userId);

      // Update user's totalLikes
  await User.findByIdAndUpdate(post.user, {
    $inc: { totalLikes: 1 }
  });

      // LOG LIKE ACTIVITY
      await logActivity(userId, "like", post._id);

      // NOTIFICATION
      if (post.user.toString() !== userId) {
        await Notification.create({
          recipient: post.user,
          sender: userId,
          type: "like",
          post: post._id
        });
        const sender = await User.findById(userId);

      const payload = {
     title: "New Like",
     body: `${sender.fullName} liked ❤️ your post`,
     click_action: "/notification.html", 
     icon: sender.profilePicture || "/uploads/images/africa.png"
  };

  await sendPushNotification(post.user, payload);
      }

    } else {
      post.likes.splice(index, 1);

       // Decrease user's totalLikes
  await User.findByIdAndUpdate(post.user, {
    $inc: { totalLikes: -1 }
      }); 
      
    }

    await post.save();
    res.json({ likes: post.likes, liked: index === -1 });

  } catch (err) {
    res.status(500).json({ message: "Like failed" });
  }
};

// STAR / UNSTAR POST
exports.starPost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found" });

    const userId = req.user.id;
    const index = post.stars.indexOf(userId);

    if (index === -1) {
      post.stars.push(userId);

       // Update user's totalStars
  await User.findByIdAndUpdate(post.user, {
    $inc: { totalStars: 1 }
    });

      // ===== LOG STAR ACTIVITY =====
      await logActivity(userId, "star", post._id);

      // NOTIFICATION
      if (post.user.toString() !== userId) {
        await Notification.create({
          recipient: post.user,
          sender: userId,
          type: "star",
          post: post._id
        });
        const sender = await User.findById(userId);

      const payload = {
     title: "New Star",
     body: `${sender.fullName} starred ⭐ your post`,
     click_action: "/notification.html", 
     icon: sender.profilePicture || "/uploads/images/africa.png"
  };

await sendPushNotification(post.user, payload);
      }

    } else {
      post.stars.splice(index, 1);

        // Decrease user's totalStars
  await User.findByIdAndUpdate(post.user, {
    $inc: { totalStars: -1 }
      });
      
    }

    await post.save();
    res.json({ stars: post.stars, starred: index === -1 });

  } catch (err) {
    res.status(500).json({ message: "Star failed" });
  }
};


exports.addVideoView = async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) return res.status(404).json({ message: "Post not found" });

    // Don't count own post views
    if (post.user.toString() === req.user.id) {
      return res.json({ views: post.views });
    }

    // Already viewed
    if (post.viewedBy.includes(req.user.id)) {
      return res.json({ views: post.views });
    }

    // New view
    post.views += 1;
    post.viewedBy.push(req.user.id);
    await post.save();

    // ===== LOG VIDEO VIEW ACTIVITY =====
     await logActivity(req.user.id, "view", post._id);

    res.json({ views: post.views });
  } catch (err) {
    console.error("ADD VIDEO VIEW ERROR:", err);
    res.status(500).json({ message: "Failed to add view" });
  }
};

// DELETE a post
exports.deletePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found" });

    // Only the post author can delete
    if (post.user.toString() !== req.user.id) {
      return res.status(403).json({ message: "Not authorized to delete this post" });
    }

    await post.deleteOne();
    res.json({ message: "Post deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};


// Get a single post by ID
exports.getSinglePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId)
      .populate("user", "username fullName profilePicture country isVerified")
      .populate("mentions", "username fullName profilePicture");

    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Add comment count
    const commentCount = await Comment.countDocuments({ post: post._id });

    res.json({
      ...post.toObject(),
      commentCount
    });

  } catch (err) {
    console.error("GET SINGLE POST ERROR:", err);
    res.status(500).json({ message: "Failed to fetch post" });
  }
};


// Get posts by hashtag
exports.getPostsByHashtag = async (req, res) => {
  try {
    const tag = req.params.tag.toLowerCase();

    // Find posts that contain the hashtag
    const posts = await Post.find({ hashtags: tag })
      .populate("user", "username fullName profilePicture country isVerified")
      .populate("mentions", "username fullName profilePicture")
      .sort({ createdAt: -1 });

    // Add comment count
    const postsWithCommentCount = await Promise.all(
      posts.map(async post => {
        const commentCount = await Comment.countDocuments({ post: post._id });
        return { ...post.toObject(), commentCount };
      })
    );

    res.status(200).json({ posts: postsWithCommentCount });
  } catch (err) {
    console.error("GET POSTS BY HASHTAG ERROR:", err);
    res.status(500).json({ message: "Failed to fetch posts by hashtag" });
  }
};
