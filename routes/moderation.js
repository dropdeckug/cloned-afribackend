const express        = require('express');
const router         = express.Router();
const auth           = require('../middleware/auth');
const Post           = require('../models/Post');
const ModerationLog  = require('../models/ModerationLog'); 
const { sendPushNotification } = require("../controllers/notificationController");

// Auto-flag route
router.post('/flag', auth, async (req, res) => {
  try {
    const { content, contentType, reasons, severity, action } = req.body; 

    await ModerationLog.create({
      userId: req.user.userId,
      content, contentType, reasons, severity, action
    }); 

    // Send push notification if severe
    if (severity === 'severe') {
      const messages = {
        hate_speech:    'Your post was removed for hate speech.',
        malicious_link: 'Your post was removed for a malicious link.',
        profanity:      'Your post was removed for inappropriate language.',
        spam_pattern:   'Your post was removed for spam.',
      };
      const body = messages[reasons[0]] ||
        'Your post violated our community guidelines.'; 

     await sendPushNotification(req.user.id, {
     title: "⚠️ Content Removed",
     body,
     click_action: "/notification.html",
     icon: "/uploads/images/africa.png"
     });
    } 

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Flag error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}); 

// User report route
router.post('/report', auth, async (req, res) => {
  try {
    const { contentId, contentType, reason } = req.body; 

    await ModerationLog.create({
      userId:      req.user.userId,
      contentId,
      contentType,
      reasons:     [reason],
      severity:    'mild',
      action:      'user_report',
    }); 

    // Auto-remove if 5+ reports
    const count = await ModerationLog.countDocuments({
      contentId,
      action: 'user_report'
    }); 

    if (count >= 5) {
      await Post.findByIdAndDelete(contentId);
    } 

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Report error:', err);
    res.status(500).json({ message: 'Server error' });
  }
}); 

// Admin — view all flagged content
router.get('/admin/flagged', auth, async (req, res) => {
  try {
    const logs = await ModerationLog.find({ status: 'pending' })
      .populate('userId', 'username email')
      .sort({ createdAt: -1 })
      .limit(50);
    res.status(200).json({ logs });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
}); 

module.exports = router;
