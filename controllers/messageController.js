const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const { sendPushNotification } = require("./notificationController");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { logActivity } = require("./userActivityController");

// Create or get a conversation (Updated with Block Check)
exports.createConversation = async (req, res) => {
  try {
    const senderId = req.user._id;
    const { receiverId } = req.body;

    // BLOCK CHECK: Prevent starting a chat if blocked
    const me = await User.findById(senderId).select("blockedUsers");
    const target = await User.findById(receiverId).select("blockedUsers");
    
    const isBlocked = (me?.blockedUsers || []).includes(receiverId) || 
                      (target?.blockedUsers || []).includes(senderId.toString());

    if (isBlocked) {
      return res.status(403).json({ message: "Cannot start conversation with this user." });
    }

    // Check if conversation already exists
    let conversation = await Conversation.findOne({
      participants: { $all: [senderId, receiverId] }
    }).populate("participants", "username fullName profilePicture country  isVerified");

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [senderId, receiverId]
      });

      conversation = await conversation.populate(
        "participants",
        "username fullName profilePicture country  isVerified"
      );
    }

    res.status(200).json(conversation);

  } catch (err) {
    console.error("CREATE CONVERSATION ERROR:", err);
    res.status(500).json({ message: "Failed to create conversation" });
  }
};

// Get all conversations (Filtered for Blocks)
exports.getConversations = async (req, res) => {
  try {
    const userId = req.user._id.toString();

    // Get block list to hide conversations
    const me = await User.findById(userId).select("blockedUsers");
    const whoBlockedMe = await User.find({ blockedUsers: userId }).select("_id");
    const hiddenUsers = [...(me.blockedUsers || []), ...whoBlockedMe.map(u => u._id)];

    const conversations = await Conversation.find({
      participants: userId,
      // Hide conversations where the other participant is blocked
      participants: { $nin: hiddenUsers }
    })
      .populate("participants", "fullName username profilePicture country  isVerified")
      .sort({ updatedAt: -1 });

    const formatted = await Promise.all(
      conversations.map(async (conv) => {
        const otherUser = conv.participants.find(
          u => u._id.toString() !== userId
        );

        const unreadCount = await Message.countDocuments({
          conversation: conv._id,
          sender: { $ne: userId },
          isRead: false
        });

        return {
          _id: conv._id,
          lastMessage: conv.lastMessage || "",
          updatedAt: conv.updatedAt,
          otherUser,
          unreadCount
        };
      })
    );   

    res.status(200).json(formatted);
  } catch (err) {
    console.error("GET CONVERSATIONS ERROR:", err);
    res.status(500).json({ message: "Failed to load inbox" });
  }
};

exports.getConversation = async (req, res) => {
  try {
    const conversation = await Conversation.findById(req.params.conversationId)
      .populate("participants", "fullName username profilePicture  isVerified");

    if (!conversation) {
      return res.status(404).json({ message: "Conversation not found" });
    }

    // BLOCK CHECK: Prevent viewing message history if blocked
    const participants = conversation.participants.map(p => p._id.toString());
    const otherUserId = participants.find(id => id !== req.user._id.toString());

    if (otherUserId) {
      const me = await User.findById(req.user._id).select("blockedUsers");
      const target = await User.findById(otherUserId).select("blockedUsers");
      
      const isBlocked = (me?.blockedUsers || []).includes(otherUserId) || 
                        (target?.blockedUsers || []).includes(req.user._id.toString());
      
      if (isBlocked) {
        return res.status(403).json({ message: "Conversation restricted." });
      }
    }

    res.status(200).json(conversation);
  } catch (err) {
    console.error("GET CONVERSATION ERROR:", err);
    res.status(500).json({ message: "Failed to load conversation" });
  }
};

// Send a message (Updated with Block Protection)
exports.sendMessage = async (req, res) => {
  try {
    const { conversationId, text } = req.body;
    const senderId = req.user._id;

    if (!text) {
      return res.status(400).json({ message: "Missing fields" });
    }

    const conversation = await Conversation.findById(conversationId).populate("participants", "_id");
    if (!conversation) return res.status(404).json({ message: "Conversation not found" });

    const recipientId = conversation.participants.find(u => u._id.toString() !== senderId.toString());

    // BLOCK CHECK: Stop the message if a block exists
    if (recipientId) {
      const me = await User.findById(senderId).select("blockedUsers");
      const target = await User.findById(recipientId).select("blockedUsers");
      
      const isBlocked = (me?.blockedUsers || []).includes(recipientId.toString()) || 
                        (target?.blockedUsers || []).includes(senderId.toString());

      
      const { handleMentions } = require("../utils/mentionHelper");
      await handleMentions(text, senderId, "message", message._id);


      if (isBlocked) {
        return res.status(403).json({ message: "Message could not be sent. User has blocked you or you have blocked them." });
      }
    }

    // Save message
    let message = await Message.create({
      conversation: conversationId,
      sender: senderId,
      text
    });

    // LOG MESSAGE ACTIVITY
    await logActivity(senderId, "message", message._id);

    // Populate sender info for frontend
    message = await message.populate("sender", "username fullName profilePicture country  isVerified");

    // Update last message in conversation
    await Conversation.findByIdAndUpdate(conversationId, { lastMessage: text });

    // Save DB notification & Push
    if (recipientId) {
      await Notification.create({
        recipient: recipientId._id,
        sender: senderId,
        type: "message"
      });

      const sender = await User.findById(senderId);
      const payload = {
        title: "New Message",
        body: `${sender.fullName} sent you a message 📩`,
        icon: sender.profilePicture || "/uploads/images/africa.png",
        data: { url: "/message.html" }
      };

      await sendPushNotification(recipientId._id, payload);
    }

    res.status(201).json({ message: "Message sent successfully", data: message });

  } catch (err) {
    console.error("SEND MESSAGE ERROR:", err);
    res.status(500).json({ message: "Failed to send message" });
  }
};

// Get messages (Filtered to prevent accidental leaks)
exports.getMessages = async (req, res) => {
  try {
    const { conversationId } = req.params;

    const messages = await Message.find({ conversation: conversationId })
      .populate("sender", "username fullName profilePicture country  isVerified")
      .sort({ createdAt: 1 });

    res.status(200).json({ messages });

  } catch (err) {
    console.error("GET MESSAGES ERROR:", err);
    res.status(500).json({ message: "Failed to load messages" });
  }
};

// Unread messages counts (Updated to hide counts from blocked users)
exports.getUnreadCount = async (req, res) => {
  try {
    const userId = req.user._id;

    // Get block lists
    const me = await User.findById(userId).select("blockedUsers");
    const whoBlockedMe = await User.find({ blockedUsers: userId }).select("_id");
    const hiddenUsers = [...(me.blockedUsers || []), ...whoBlockedMe.map(u => u._id)];

    const conversations = await Conversation.find({
      participants: userId,
      participants: { $nin: hiddenUsers } // Only count from non-blocked conversations
    }).select("_id");

    const conversationIds = conversations.map(c => c._id);

    const count = await Message.countDocuments({
      conversation: { $in: conversationIds },
      sender: { $ne: userId },
      isRead: false
    });

    res.status(200).json({ count });

  } catch (err) {
    res.status(500).json({ message: "Failed to fetch unread count" });
  }
};

// Marked unread messages
exports.markMessagesAsRead = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user._id;

    await Message.updateMany(
      {
        conversation: conversationId,
        sender: { $ne: userId }, 
        isRead: false
      },
      {
        $set: { isRead: true }
      }
    );

    res.status(200).json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Failed to mark messages as read" });
  }
};
