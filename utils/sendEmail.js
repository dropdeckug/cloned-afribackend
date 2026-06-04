// utils/sendEmail.js
const sgMail = require("@sendgrid/mail");

sgMail.setApiKey(process.env.SENDGRID_API_KEY);

const sendEmail = async (to, subject, html) => {
  try {
    const msg = {
      to,
      from: process.env.SENDGRID_SENDER, 
      subject,
      html,
    };
    await sgMail.send(msg);
    console.log("Email sent to", to);
  } catch (err) {
    console.error("SendGrid error:", err);
    throw new Error("Email sending failed");
  }
};

module.exports = sendEmail;
