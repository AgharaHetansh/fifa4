// server.js - Main Backend Server
// WorldCup 2026 ELO Analyst AI Agent with Google Cloud Agent Builder Integration

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("public")); // Serve static files from public directory

// ─────────────────────────────────────────
// LOAD ELO DATA FROM JSON FILE
// ─────────────────────────────────────────
let eloData = [];
try {
  const raw = fs.readFileSync(
    process.env.ELO_DATA_FILE || "./elo_ratings_wc2026 (1).json",
    "utf8",
  );
  eloData = JSON.parse(raw);
  console.log(`✅ Loaded ${eloData.length} ELO records`);
} catch (err) {
  console.error("❌ Failed to load ELO data:", err.message);
}

// ─────────────────────────────────────────
// LOAD SYSTEM PROMPT
// ─────────────────────────────────────────
let systemPrompt = "";
try {
  systemPrompt = fs.readFileSync("./system_prompt.txt", "utf8");
  console.log("✅ System prompt loaded");
} catch (err) {
  console.error("❌ Failed to load system prompt:", err.message);
}

// ─────────────────────────────────────────
// CONNECT TO MONGODB ATLAS
// ─────────────────────────────────────────
let db = null;
let conversationsCollection = null;

async function connectToDatabase() {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.warn("⚠️ MONGODB_URI environment variable is not defined in .env");
      return;
    }
    console.log("🔌 Connecting to MongoDB Atlas...");
    const mongoClient = new MongoClient(mongoUri);
    await mongoClient.connect();
    db = mongoClient.db("worldcup2026");
    conversationsCollection = db.collection("agent_conversations");
    console.log("✅ MongoDB connected successfully");
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err.message);
  }
}
connectToDatabase();

// ─────────────────────────────────────────
// HELPER: GET 2026 DATA ONLY
// ─────────────────────────────────────────
function get2026Data() {
  const yearData = eloData.filter((d) => d.year === 2026);

  // Sort by rating descending
  yearData.sort((a, b) => b.rating - a.rating);

  // Deduplicate so each country only appears once
  const uniqueTeams = [];
  const seen = new Set();

  for (const team of yearData) {
    if (!seen.has(team.country)) {
      seen.add(team.country);
      uniqueTeams.push(team);
    }
  }

  return uniqueTeams;
}

// ─────────────────────────────────────────
// HELPER: GET TEAM HISTORY
// ─────────────────────────────────────────
function getTeamHistory(country) {
  return eloData
    .filter((d) => d.country.toLowerCase() === country.toLowerCase())
    .sort((a, b) => a.year - b.year);
}

// ─────────────────────────────────────────
// HELPER: ELO WIN PROBABILITY
// ─────────────────────────────────────────
function eloWinProbability(ratingA, ratingB) {
  return ((1 / (1 + Math.pow(10, (ratingB - ratingA) / 400))) * 100).toFixed(1);
}

// ─────────────────────────────────────────
// HELPER: DIRECT CALL TO GEMINI API
// ─────────────────────────────────────────
async function callGemini(message, history = []) {
  // Get relevant 2026 data to inject into context
  const wc2026Teams = get2026Data();
  const dataContext = JSON.stringify(wc2026Teams);

  // Build full prompt with data
  const fullSystemPrompt = `
${systemPrompt}

=== YOUR LIVE DATA (2026 ELO Rankings) ===
${dataContext}

Use the above data to answer the user's question.
  `;

  // Build Gemini-format messages from chat history
  const geminiHistory = history.map((msg) => ({
    role: msg.role === "assistant" ? "model" : "user",
    parts: [{ text: msg.content }],
  }));

  // Call Gemini API with correct format (API key as query param)
  const apiKey = process.env.GEMINI_API_KEY || process.env.AI_PLATFORM_API_KEY;
  const apiUrl = `${process.env.AI_PLATFORM_URL}?key=${apiKey}`;

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: fullSystemPrompt }],
      },
      contents: [
        ...geminiHistory,
        { role: "user", parts: [{ text: message }] },
      ],
      generationConfig: {
        maxOutputTokens: 1000,
      },
    }),
  });

  const data = await response.json();

  if (data.error) {
    console.error("Gemini API error:", data.error);
    throw new Error(data.error.message || "Gemini API error");
  }

  return data.candidates?.[0]?.content?.parts?.[0]?.text || "No response";
}

// ─────────────────────────────────────────
// GOOGLE AGENT BUILDER CLIENT WRAPPER
// ─────────────────────────────────────────
class AgentBuilder {
  constructor() {
    this.client = null;
    this.isConnected = false;
    this.projectId = process.env.GOOGLE_CLOUD_PROJECT;
    this.agentId = process.env.GOOGLE_AGENT_ID;
    this.location = process.env.GOOGLE_LOCATION || 'us-central1';
  }

  async initialize() {
    // Basic verification of required configurations
    if (!this.projectId || !this.agentId || this.agentId === 'your-agent-id') {
      this.isConnected = false;
      console.log('⚠️ Agent Builder environment variables not set. Using Gemini fallback.');
      return;
    }

    try {
      const { SessionsClient } = require('@google-cloud/dialogflow-cx');
      this.client = new SessionsClient({
        apiEndpoint: `${this.location}-dialogflow.googleapis.com`
      });
      this.isConnected = true;
      console.log('✅ Google Agent Builder client initialized');
    } catch (err) {
      this.isConnected = false;
      console.log('⚠️ Agent Builder not available, using Gemini fallback. Details:', err.message);
    }
  }

  buildSessionPath(sessionId) {
    return this.client.projectLocationAgentSessionPath(
      this.projectId,
      this.location,
      this.agentId,
      sessionId
    );
  }

  async detectIntent(message, sessionId) {
    const sessionPath = this.buildSessionPath(sessionId);
    const request = {
      session: sessionPath,
      queryInput: {
        text: { text: message },
        languageCode: 'en'
      }
    };
    const [response] = await this.client.detectIntent(request);
    
    // Check if the agent returned a response message
    if (response.queryResult && 
        response.queryResult.responseMessages && 
        response.queryResult.responseMessages.length > 0 &&
        response.queryResult.responseMessages[0].text) {
      return response.queryResult.responseMessages[0].text.text[0];
    }
    
    throw new Error("No text response from Agent Builder");
  }
}

// Instantiate and initialize AgentBuilder
const agentBuilder = new AgentBuilder();
agentBuilder.initialize();

// ─────────────────────────────────────────
// ROUTE: CHAT WITH DIRECT GEMINI (FALLBACK/LEGACY)
// ─────────────────────────────────────────
app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    const reply = await callGemini(message, history);
    res.json({ reply, success: true, source: 'gemini-fallback' });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: err.message, success: false });
  }
});

// ─────────────────────────────────────────
// ROUTE: CHAT WITH GOOGLE AGENT BUILDER (PRIMARY)
// ─────────────────────────────────────────
app.post("/api/agent-chat", async (req, res) => {
  const { message, sessionId, history = [] } = req.body;
  let reply = "";
  let source = "";

  try {
    // Check if Agent Builder is connected and enabled
    if (agentBuilder.isConnected && process.env.USE_AGENT_BUILDER === "true") {
      reply = await agentBuilder.detectIntent(message, sessionId || "default");
      source = "google-agent-builder";
    } else {
      // Direct Fallback to Gemini
      reply = await callGemini(message, history);
      source = "gemini-fallback";
    }

    // Save conversation to MongoDB if connection is ready
    if (conversationsCollection) {
      await conversationsCollection.insertOne({
        sessionId: sessionId || "default",
        message,
        reply,
        source,
        timestamp: new Date()
      }).catch(dbErr => console.error("❌ MongoDB save error:", dbErr.message));
    }

    res.json({ reply, source, success: true });

  } catch (err) {
    console.error("⚠️ Agent Builder chat error, falling back to Gemini:", err.message);
    
    // Catch block fallback to Gemini
    try {
      reply = await callGemini(message, history);
      source = "gemini-fallback";

      // Save fallback conversation to MongoDB
      if (conversationsCollection) {
        await conversationsCollection.insertOne({
          sessionId: sessionId || "default",
          message,
          reply,
          source,
          timestamp: new Date()
        }).catch(dbErr => console.error("❌ MongoDB save error:", dbErr.message));
      }

      res.json({ reply, source, success: true });
    } catch (fallbackErr) {
      console.error("❌ Fallback Gemini error:", fallbackErr.message);
      res.status(500).json({ error: fallbackErr.message, success: false });
    }
  }
});

// ─────────────────────────────────────────
// ROUTE: GET AGENT BUILDER STATUS
// ─────────────────────────────────────────
app.get("/api/agent-status", (req, res) => {
  res.json({
    connected: agentBuilder.isConnected,
    useAgentBuilder: process.env.USE_AGENT_BUILDER === "true",
    fallbackActive: !agentBuilder.isConnected || process.env.USE_AGENT_BUILDER !== "true"
  });
});

// ─────────────────────────────────────────
// ROUTE: GET TOP TEAMS (2026)
// ─────────────────────────────────────────
app.get("/api/rankings", (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const teams = get2026Data().slice(0, limit);
  res.json({ teams, total: teams.length });
});

// ─────────────────────────────────────────
// ROUTE: GET TEAM DETAILS
// ─────────────────────────────────────────
app.get("/api/team/:name", (req, res) => {
  const name = req.params.name;
  const current = eloData.find(
    (d) => d.country.toLowerCase() === name.toLowerCase() && d.year === 2026,
  );
  const history = getTeamHistory(name);

  if (!current) {
    return res.status(404).json({ error: "Team not found in 2026 data" });
  }

  res.json({ current, history });
});

// ─────────────────────────────────────────
// ROUTE: HEAD TO HEAD COMPARISON
// ─────────────────────────────────────────
app.get("/api/h2h", (req, res) => {
  const { team1, team2 } = req.query;

  const t1 = eloData.find(
    (d) => d.country.toLowerCase() === team1.toLowerCase() && d.year === 2026,
  );
  const t2 = eloData.find(
    (d) => d.country.toLowerCase() === team2.toLowerCase() && d.year === 2026,
  );

  if (!t1 || !t2) {
    return res.status(404).json({ error: "One or both teams not found" });
  }

  const t1WinProb = eloWinProbability(t1.rating, t2.rating);
  const t2WinProb = eloWinProbability(t2.rating, t1.rating);

  res.json({
    team1: { ...t1, win_probability: `${t1WinProb}%` },
    team2: { ...t2, win_probability: `${t2WinProb}%` },
    favorite: t1.rating > t2.rating ? t1.country : t2.country,
    rating_difference: Math.abs(t1.rating - t2.rating),
  });
});

// ─────────────────────────────────────────
// START SERVER
// ─────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
  console.log(`📊 ELO data: ${eloData.length} records loaded`);
});
