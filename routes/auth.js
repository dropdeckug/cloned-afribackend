const express = require('express');
const router  = express.Router();
const { OAuth2Client } = require('google-auth-library');
const jwt  = require('jsonwebtoken');
const User = require('../models/User'); // your existing User model 

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID); 

router.post('/google', async (req, res) => {
  try {
    const { credential } = req.body; 

    if (!credential) {
      return res.status(400).json({ message: 'No credential provided' });
    } 

    // Verify the Google token — never skip this
    const ticket = await client.verifyIdToken({
      idToken:  credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    }); 

    const payload = ticket.getPayload(); 

    // Extract user info from Google
    const { email, name, picture, sub: googleId } = payload; 

    // Check if user already exists
    let user = await User.findOne({ email }); 

    if (!user) {
      // Create new user from Google data
      user = await User.create({
        fullName:       name,
        email:          email,
        googleId:       googleId,
        profilePicture: picture,
        authProvider:   'google',
        // No password needed for Google users
      });
    } 

    // Issue your own app JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    ); 

    return res.status(200).json({ token, user: { id: user._id, email, name } }); 

  } catch (err) {
    console.error('Google auth error:', err);
    return res.status(401).json({ message: 'Google authentication failed' });
  }
}); 

module.exports = router;
