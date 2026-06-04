// routes/messageRoutes.js
const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");

const {
  createConversation,
  getConversations,
  sendMessage,
  getMessages,
  getConversation,
  getUnreadCount,
  markMessagesAsRead
} = require("../controllers/messageController");

// STATIC ROUTES FIRST
router.post("/createConversation", auth, createConversation);
router.get("/conversations", auth, getConversations);
router.post("/send", auth, sendMessage);

// UNREAD MESSAGES COUNT
router.get("/unread-count", auth, getUnreadCount);
// MARKED UNREAD MESSAGES
router.put("/read/:conversationId", auth, markMessagesAsRead);

// CHAT HEADER DATA
router.get("/conversation/:conversationId", auth, getConversation);

// DYNAMIC ROUTE LAST
router.get("/:conversationId", auth, getMessages);

module.exports = router;
