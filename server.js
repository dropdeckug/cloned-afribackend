

// server.js
const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const connectDB = require("./config/db");

// Load environment variables first
dotenv.config();

// Connect to MongoDB
connectDB();

const app = express();

// Middlewares
app.use(cors());

// body parses (only define ones - with limit) 
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// static folder 
app.use(express.static("public")); 


// debug logger 
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Routes
const userRoutes = require("./routes/userRoutes");
app.use("/api/users", userRoutes);

const postRoutes = require("./routes/postRoutes");
app.use("/api/posts", postRoutes);

app.use("/api/messages", require("./routes/messageRoutes"));

app.use("/api/explore", require("./routes/exploreRoutes"));

app.use("/api/comments", require("./routes/commentRoutes"));

app.use("/api/notifications", require("./routes/notificationRoutes"));

app.use("/api/explore/comments", require("./routes/exploreCommentRoutes"));

// story routes 
const storyRoutes = require("./routes/storyRoutes");
app.use("/api/stories", storyRoutes);

// moderation routes 
const moderationRoutes = require('./routes/moderation');
app.use('/api/moderation', moderationRoutes);

// analytics routes
const analyticsRoutes = require("./routes/analyticsRoutes");
app.use("/api/analytics", analyticsRoutes);

// Vybze routes 
const vybzeRoutes = require("./routes/vybzeRoutes");
app.use("/api/vybze", vybzeRoutes);

// feedback routes
const feedbackRoutes = require("./routes/feedbackRoutes");
app.use("/api/feedback", feedbackRoutes);

// Google auth 
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);

// waitlist routes
const waitlistRoutes = require("./routes/waitlistRoutes");
app.use("/api/waitlist", waitlistRoutes);

// poll routes 
const pollRoutes = require("./routes/pollRoutes");
app.use("/api/polls", pollRoutes);


// session routes 
const sessionRoutes = require("./routes/sessionRoutes");
app.use("/api/session", sessionRoutes);

// wallet routes 
app.use(
  "/api/wallet",
  require("./routes/walletRoutes")
);


// global error handler 
app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR:", err);
  res.status(500).json({ message: err.message });
});

// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));












