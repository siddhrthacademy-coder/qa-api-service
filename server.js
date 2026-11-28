const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Credentials & API Keys (Trim extra spaces/newlines)
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@example.com").trim();
const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || "secret123").trim();

const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || "").trim();
const TINYFISH_API_KEY = (process.env.TINYFISH_API_KEY || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const TAVILY_API_KEY = (process.env.TAVILY_API_KEY || "").trim();

const validApiKeys = new Set();

const qaDatabase = [
  { question: "tumhara naam kya hai", answer: "Mera naam Q&A API Bot hai." },
  { question: "render kya hai", answer: "Render ek cloud platform hai jahan web apps aur APIs host ki jaati hain." }
];

// Safe Response Reader (HTML vs JSON handle karne ke liye)
async function parseSafeResponse(response, providerName) {
  const rawText = await response.text();
  try {
    const json = JSON.parse(rawText);
    return { ok: response.ok, status: response.status, data: json };
  } catch (e) {
    // Agar HTML ya plain text aaya hai to uska status aur shuruat ke 80 characters dikhayein
    const preview = rawText.replace(/\s+/g, ' ').slice(0, 80);
    throw new Error(`HTTP ${response.status} (Not JSON): ${preview}`);
  }
}

// 1. OpenAI Call
async function askOpenAI(question) {
  if (!OPENAI_API_KEY) throw new Error("Key missing");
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
  const { ok, status, data } = await parseSafeResponse(response, "OpenAI");
  const reply = data.choices?.at(0)?.message?.content;
  if (!ok || !reply) {
    throw new Error(data.error?.message || `HTTP ${status}`);
  }
  return reply.trim();
}

// 2. TinyFish Call (Apne TinyFish API docs ke hisaab se URL check karein)
async function askTinyFish(question) {
  if (!TINYFISH_API_KEY) throw new Error("Key missing");
  const response = await fetch("https://tinyfish.ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${TINYFISH_API_KEY}`
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: question }]
    })
  });
  const { ok, status, data } = await parseSafeResponse(response, "TinyFish");
  const reply = data.choices?.at(0)?.message?.content || data.answer || data.response;
  if (!ok || !reply) {
    throw new Error(`HTTP ${status}`);
  }
  return reply.trim();
}

// 3. Gemini Call
async function askGemini(question) {
  if (!GEMINI_API_KEY) throw new Error("Key missing");
  const url = `https://googleapis.com{GEMINI_API_KEY}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: question }] }]
    })
  });
  const { ok, status, data } = await parseSafeResponse(response, "Gemini");
  const reply = data.candidates?.at(0)?.content?.parts?.at(0)?.text;
  if (!ok || !reply) {
    throw new Error(data.error?.message || `HTTP ${status}`);
  }
  return reply.trim();
}

// 4. Tavily Search API Call
async function askTavily(question) {
  if (!TAVILY_API_KEY) throw new Error("Key missing");
  const response = await fetch("https://tavily.com", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${TAVILY_API_KEY}`
    },
    body: JSON.stringify({
      query: question,
      include_answer: true,
      search_depth: "basic"
    })
  });
  const { ok, status, data } = await parseSafeResponse(response, "Tavily");
  const reply = data.answer || data.results?.at(0)?.content;
  if (!ok || !reply) {
    throw new Error(data.detail || `HTTP ${status}`);
  }
  return reply.trim();
}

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

// Endpoint 2: Ask Question
app.post('/ask', async (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const { question } = req.body;

  if (!apiKey || !validApiKeys.has(apiKey)) {
    return res.status(403).json({ success: false, message: "Invalid ya missing API Key!" });
  }
  if (!question) {
    return res.status(400).json({ success: false, message: "Kripya koi question likhein." });
  }

  const cleanQuestion = question.trim().toLowerCase();
  const matchedQA = qaDatabase.find(item => item.question.toLowerCase() === cleanQuestion);

  if (matchedQA) {
    return res.json({ success: true, source: "local_db", answer: matchedQA.answer });
  }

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
      errorDetails.push(`${provider.name}: ${error.message}`);
    }
  }

  return res.status(502).json({
    success: false,
    message: "Sabhi APIs fail ho gayin -> " + errorDetails.join(" | ")
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
