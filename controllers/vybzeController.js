const Post = require("../models/Post");
const Comment = require("../models/Comment");
const User = require("../models/User");




exports.getVybzeFeed = async (req, res) => {
  try {
    let userId = null;
    let followingIds = [];
    let interests = [];

    // ===============================
    // GET USER (IF LOGGED IN)
    // ===============================
    if (req.user) {
      userId = req.user._id;

      const currentUser = await User.findById(userId)
        .select("following interests");

      followingIds = currentUser?.following || [];
      interests = currentUser?.interests || [];
    }

    // ===============================
    // FETCH VIDEOS (ALWAYS EXCLUDE OWN)
    // ===============================
    let query = {
      video: { $exists: true, $ne: null },
      createdAt: {
        $gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
      }
    };

    // ALWAYS exclude own videos if user exists
    if (userId) {
      query.user = { $ne: userId };
    }

    let videos = await Post.find(query)
      .sort({ createdAt: -1 })
      .limit(500)
      .populate("user", "fullName username profilePicture isVerified country followers")
      .populate("mentions", "username fullName profilePicture"); 

    // ===============================
    // SCORE VIDEOS
    // ===============================
    const scoredVideos = await Promise.all(
      videos.map(async (video) => {
        let score = 0;

        const likes = video.likes?.length || 0;
        const stars = video.stars?.length || 0;
        const views = video.views || 0;

        const commentCount = await Comment.countDocuments({ post: video._id });

        const hoursAgo =
          (Date.now() - new Date(video.createdAt)) / (1000 * 60 * 60);

        // FOLLOWING BOOST
        if (
          userId &&
          followingIds.some(id => id.toString() === video.user._id.toString())
        ) {
          score += 15;
        }

        // INTEREST MATCH
        if (
          userId &&
          video.hashtags &&
          video.hashtags.length > 0 &&
          interests.length > 0
        ) {
          const match = video.hashtags.some(tag =>
            interests.includes(tag)
          );
          if (match) score += 12;
        }

        // ENGAGEMENT
        score += likes * 1.2;
        score += stars * 1.5;
        score += commentCount * 1.5;
        score += views * 0.3;

        // FRESH BOOST
        if (hoursAgo < 1) score += 40;
        else if (hoursAgo < 6) score += 25;
        else if (hoursAgo < 24) score += 10;

        // SMALL CREATOR BOOST
        const followerCount = video.user.followers?.length || 0;
        if (followerCount < 500) {
          score += (500 - followerCount) / 20;
        }

        // RANDOM BOOST
        score += Math.random() * 6;

        // EXTRA RANDOM FOR GUESTS
        if (!userId) {
          score += Math.random() * 10;
        }

        // TIME DECAY
        score -= hoursAgo * 0.2;

        return {
          ...video.toObject(),
          commentCount,
          score
        };
      })
    );

    // ===============================
    // SORT
    // ===============================
    scoredVideos.sort((a, b) => b.score - a.score);

    // ===============================
    // DIVERSITY
    // ===============================
    const creatorCount = {};
    const finalFeed = [];

    for (let video of scoredVideos) {
      const uid = video.user._id.toString();
      creatorCount[uid] = creatorCount[uid] || 0;

      if (creatorCount[uid] < 4) {
        finalFeed.push(video);
        creatorCount[uid]++;
      }
    }

    // ===============================
    // DISCOVERY MIX
    // ===============================
    const shuffled = [...finalFeed].sort(() => 0.5 - Math.random());

    let mixedFeed = [];
    let randomIndex = 0;

    finalFeed.forEach((video, i) => {
      mixedFeed.push(video);

      if (i % 5 === 0 && shuffled[randomIndex]) {
        mixedFeed.push(shuffled[randomIndex]);
        randomIndex++;
      }
    });

    // ===============================
    // FINAL SAFETY FILTER (CRITICAL)
    // ===============================
    const safeFeed = mixedFeed.filter(video => {
      if (!userId) return true;
      return video.user._id.toString() !== userId.toString();
    });

    res.status(200).json({
      videos: safeFeed
    });

  } catch (error) {
    console.error("Vybze feed error:", error);
    res.status(500).json({ message: "Failed to load Vybze feed" });
  }
};






exports.getSingleVideo = async (req, res) => {
  try {
    const { videoId } = req.params;

    const video = await Post.findById(videoId)
      .populate("user", "fullName username profilePicture isVerified country followers")
      .populate("mentions", "username fullName profilePicture");

    if (!video || !video.video) {
      return res.status(404).json({ message: "Video not found" });
    }

    // Count comments
    const commentCount = await Comment.countDocuments({ post: video._id });

    // Optional: check if current user liked/starred
    let isLiked = false;
    let isStarred = false;

    if (req.user) {
      const userId = req.user._id.toString();

      isLiked = video.likes?.some(id => id.toString() === userId);
      isStarred = video.stars?.some(id => id.toString() === userId);
    }

    res.status(200).json({
      video: {
        ...video.toObject(),
        commentCount,
        isLiked,
        isStarred
      }
    });

  } catch (error) {
    console.error("Get video error:", error);
    res.status(500).json({ message: "Failed to load video" });
  }
};
