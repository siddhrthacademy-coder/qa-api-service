const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Credentials & API Keys (Render Environment Variables se load honge)
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@example.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "secret123";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const TINYFISH_API_KEY = process.env.TINYFISH_API_KEY || "";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const TAVILY_API_KEY = process.env.TAVILY_API_KEY || "";

const validApiKeys = new Set();

// Local Q&A Database
const qaDatabase = [
  { question: "tumhara naam kya hai", answer: "Mera naam Q&A API Bot hai." },
  { question: "render kya hai", answer: "Render ek cloud platform hai jahan web apps aur APIs host ki jaati hain." }
];

// --- AI & Search API Helper Functions ---

// 1. OpenAI Call
async function askOpenAI(question) {
  if (!OPENAI_API_KEY) throw new Error("OpenAI key missing");
  const response = await fetch("https://openai.com", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: question }]
    })
  });
  const data = await response.json();
  const reply = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!response.ok || !reply) {
    throw new Error(data.error ? data.error.message : "OpenAI failed");
  }
  return reply.trim();
}

// 2. TinyFish Call
async function askTinyFish(question) {
  if (!TINYFISH_API_KEY) throw new Error("TinyFish key missing");
  const response = await fetch("https://tinyfish.io", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${TINYFISH_API_KEY}`
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: question }]
    })
  });
  const data = await response.json();
  const reply = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || data.answer || data.response;
  if (!response.ok || !reply) {
    throw new Error("TinyFish failed");
  }
  return reply.trim();
}

// 3. Gemini Call
async function askGemini(question) {
  if (!GEMINI_API_KEY) throw new Error("Gemini key missing");
  const url = `https://googleapis.com{GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: question }] }]
    })
  });
  const data = await response.json();
  const reply = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if (!response.ok || !reply) {
    throw new Error(data.error ? data.error.message : "Gemini failed");
  }
  return reply.trim();
}

// 4. Tavily Search API Call
async function askTavily(question) {
  if (!TAVILY_API_KEY) throw new Error("Tavily key missing");
  const response = await fetch("https://tavily.com", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      api_key: TAVILY_API_KEY,
      query: question,
      include_answer: true,
      search_depth: "basic"
    })
  });
  const data = await response.json();
  const reply = data.answer || (data.results && data.results[0] && data.results[0].content);
  if (!response.ok || !reply) {
    throw new Error(data.detail || "Tavily failed");
  }
  return reply.trim();
}

// --- API Endpoints ---

// Endpoint 1: API Key Generate
app.post('/generate-key', (req, res) => {
  const { email, password } = req.body;
  if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
    const newKey = 'sk_live_' + crypto.randomBytes(16).toString('hex');
    validApiKeys.add(newKey);
    return res.json({ success: true, apiKey: newKey });
  }
  return res.status(401).json({ success: false, message: "Galat email ya password!" });
});

// Endpoint 2: Ask Question (Local DB -> OpenAI -> TinyFish -> Gemini -> Tavily)
app.post('/ask', async (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const { question } = req.body;

  if (!apiKey || !validApiKeys.has(apiKey)) {
    return res.status(403).json({ success: false, message: "Invalid ya missing API Key!" });
  }
  if (!question) {
    return res.status(400).json({ success: false, message: "Kripya koi question likhein." });
  }

  // Step 1: Local Database Check
  const cleanQuestion = question.trim().toLowerCase();
  const matchedQA = qaDatabase.find(item => item.question.toLowerCase() === cleanQuestion);

  if (matchedQA) {
    return res.json({ success: true, source: "local_db", answer: matchedQA.answer });
  }

  // Step 2: Sequential Fallback Loop
  const providers = [
    { name: "openai", fn: askOpenAI },
    { name: "tinyfish", fn: askTinyFish },
    { name: "gemini", fn: askGemini },
    { name: "tavily", fn: askTavily }
  ];

  const errorDetails = [];

  for (const provider of providers) {
    try {
      const answer = await provider.fn(question);
      if (answer) {
        return res.json({
          success: true,
          source: provider.name,
          answer: answer
        });
      }
    } catch (error) {
      console.log(`${provider.name} fail hua: ${error.message}`);
      errorDetails.push(`${provider.name}: ${error.message}`);
    }
  }

  return res.status(502).json({
    success: false,
    message: "Sabhi APIs fail ho gayin.",
    errors: errorDetails
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
