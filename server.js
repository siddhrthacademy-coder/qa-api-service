const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 1. Authorized User Credentials (Production mein Render Environment Variables use karein)
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@gmail.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "secret123";

// Generated API Keys store karne ke liye Set (Temporary memory)
const validApiKeys = new Set();

// 2. Question & Answer Database
const qaDatabase = [
  { question: "tumhara naam kya hai", answer: "Mera naam Q&A API Bot hai." },
  { question: "render kya hai", answer: "Render ek cloud platform hai jahan web apps aur APIs host ki jaati hain." },
  { question: "hello", answer: "Namaste! Main aapki kya madad kar sakta hun?" },
  { question: "api key kaise milegi", answer: "Sahi email aur password bhej kar /generate-key endpoint se API key prapt karein." }
];

// Endpoint 1: API Key Generate karne ke liye (Email & Password check ke saath)
app.post('/generate-key', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "Email aur password dono zaroori hain." });
  }

  // Email aur Password match check
  if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
    const newKey = 'sk_live_' + crypto.randomBytes(16).toString('hex');
    validApiKeys.add(newKey);
    return res.json({
      success: true,
      apiKey: newKey,
      message: "API Key safaltapurvak generate ho gayi hai!"
    });
  } else {
    return res.status(401).json({
      success: false,
      message: "Galat email ya password! API Key generate nahi ho sakti."
    });
  }
});

// Endpoint 2: Question puchne ke liye (API Key validation ke saath)
app.post('/ask', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const { question } = req.body;

  // Check 1: API key valid hai ya nahi
  if (!apiKey || !validApiKeys.has(apiKey)) {
    return res.status(403).json({
      success: false,
      message: "Invalid ya missing API Key! Kripya pehle valid key generate karein."
    });
  }

  // Check 2: Question bheja gaya hai ya nahi
  if (!question) {
    return res.status(400).json({
      success: false,
      message: "Kripya koi question likhein."
    });
  }

  // Check 3: Question match karna (Case-insensitive aur extra spaces hatakar)
  const cleanQuestion = question.trim().toLowerCase();
  const matchedQA = qaDatabase.find(
    (item) => item.question.toLowerCase() === cleanQuestion
  );

  if (matchedQA) {
    return res.json({
      success: true,
      answer: matchedQA.answer
    });
  } else {
    return res.status(404).json({
      success: false,
      message: "Maaf kijiyega, is sawal ka jawab database mein nahi mila."
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
