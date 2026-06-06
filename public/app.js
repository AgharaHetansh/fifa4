// ============================================
// Frontend JavaScript - WorldCup 2026 ELO Agent
// ============================================

const API_BASE = "http://localhost:3000/api";

// ============================================
// STATE MANAGEMENT
// ============================================
const state = {
  currentView: "dashboard",
  chatHistory: [],
  messageCount: 0,
  isDarkMode: true,
};

// ============================================
// DOM ELEMENTS
// ============================================
const elements = {
  navBtns: document.querySelectorAll(".nav-btn"),
  views: document.querySelectorAll(".view"),
  messages: document.getElementById("messages"),
  chatInput: document.getElementById("chat-input"),
  sendBtn: document.getElementById("send-btn"),
  themeBtn: document.getElementById("theme-btn"),
  rankingsList: document.getElementById("rankings-list"),
  teamSearch: document.getElementById("team-search"),
  teamSearchBtn: document.getElementById("team-search-btn"),
  teamDetails: document.getElementById("team-details"),
  team1Input: document.getElementById("team1-input"),
  team2Input: document.getElementById("team2-input"),
  compareBtn: document.getElementById("compare-btn"),
  h2hResult: document.getElementById("h2h-result"),
  
  // Dashboard Elements
  dashTotalTeams: document.getElementById("dash-total-teams"),
  dashAvgRating: document.getElementById("dash-avg-rating"),
  dashTopConfed: document.getElementById("dash-top-confed"),
  podiumContainer: document.getElementById("podium-container"),
};

// ============================================
// SESSION ID MANAGEMENT
// ============================================
function getOrCreateSessionId() {
  let sessionId = localStorage.getItem("chat_session_id");
  if (!sessionId) {
    // Generate UUID/Unique identifier
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      sessionId = crypto.randomUUID();
    } else {
      // Fallback simple UUID generator
      sessionId = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    }
    localStorage.setItem("chat_session_id", sessionId);
    console.log("🎟️ Generated new session ID:", sessionId);
  }
  return sessionId;
}

// ============================================
// AGENT STATUS INDICATOR
// ============================================
async function updateAgentStatus() {
  try {
    const response = await fetch(`${API_BASE}/agent-status`);
    const data = await response.json();
    const statusDot = document.getElementById("status-dot");
    const statusText = document.getElementById("status-text");

    if (statusDot && statusText) {
      if (data.connected && data.useAgentBuilder) {
        statusDot.className = "status-dot connected";
        statusText.textContent = "Google Agent Connected";
        console.log("✅ Google Agent Builder is connected and active");
      } else {
        statusDot.className = "status-dot fallback";
        statusText.textContent = "Using Gemini Fallback";
        console.log("⚠️ Agent Builder not available or disabled, using Gemini fallback");
      }
    }
  } catch (err) {
    console.error("❌ Failed to fetch agent status:", err);
    const statusDot = document.getElementById("status-dot");
    const statusText = document.getElementById("status-text");
    if (statusDot && statusText) {
      statusDot.className = "status-dot fallback";
      statusText.textContent = "Using Gemini Fallback";
    }
  }
}

// ============================================
// INITIALIZATION
// ============================================
document.addEventListener("DOMContentLoaded", () => {
  console.log("🚀 Frontend loaded");

  // Setup event listeners
  setupNavigation();
  setupChat();
  setupTheme();
  setupRankings();
  setupTeamDetails();
  setupH2H();
  setupDashboard();

  // Load initial status and data
  updateAgentStatus();
  loadRankings();
});

// ============================================
// DASHBOARD LOGIC
// ============================================
async function setupDashboard() {
  try {
    const response = await fetch(`${API_BASE}/rankings?limit=100`);
    const data = await response.json();
    
    if (!data.teams || data.teams.length === 0) return;
    
    // Quick Stats
    elements.dashTotalTeams.textContent = data.teams.length;
    
    const avgRating = data.teams.reduce((acc, t) => acc + t.rating, 0) / data.teams.length;
    elements.dashAvgRating.textContent = Math.round(avgRating);
    
    // Calculate top confederation
    const confeds = {};
    data.teams.forEach(t => {
      confeds[t.confederation] = (confeds[t.confederation] || 0) + 1;
    });
    const topConfed = Object.keys(confeds).reduce((a, b) => confeds[a] > confeds[b] ? a : b);
    elements.dashTopConfed.textContent = topConfed;

    // Podium (Top 3)
    const top3 = data.teams.slice(0, 3);
    const podiumHtml = top3.map((team, idx) => {
      let medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉";
      return `
        <div class="team-card" style="text-align: center;" onclick="document.querySelector('[data-view=\\'rankings\\']').click()">
          <div style="font-size: 32px; margin-bottom: 10px;">${medal}</div>
          <div class="team-name" style="margin-bottom: 5px; font-size: 20px;">${team.country}</div>
          <div class="info-value" style="font-size: 16px;">${team.rating} ELO</div>
        </div>
      `;
    }).join("");
    
    elements.podiumContainer.innerHTML = podiumHtml;
  } catch (err) {
    console.error("Dashboard error:", err);
  }
}

// ============================================
// NAVIGATION LOGIC
// ============================================
function setupNavigation() {
  elements.navBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      switchView(view);
    });
  });
}

function switchView(viewName) {
  // Remove active class from all views and nav buttons
  elements.views.forEach((v) => v.classList.remove("active"));
  elements.navBtns.forEach((b) => b.classList.remove("active"));

  // Add active class to selected view and nav button
  document.getElementById(`${viewName}-view`).classList.add("active");
  document.querySelector(`[data-view="${viewName}"]`).classList.add("active");

  state.currentView = viewName;
  console.log(`📍 Switched to ${viewName} view`);

  // Load data if needed
  if (viewName === "rankings") {
    loadRankings();
  }
  
  // Refresh agent builder status when going to chat tab
  if (viewName === "chat") {
    updateAgentStatus();
  }
}

// ============================================
// CHAT LOGIC
// ============================================
function setupChat() {
  elements.sendBtn.addEventListener("click", sendMessage);
  elements.chatInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
}

async function sendMessage() {
  const message = elements.chatInput.value.trim();

  if (!message) {
    alert("Please enter a message");
    return;
  }

  // Add user message to UI
  addMessage(message, "user");
  elements.chatInput.value = "";

  // Add to chat history
  state.chatHistory.push({ role: "user", content: message });

  // Show loading indicator
  const loadingHtml = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
  const loadingId = addMessage("", "loading");
  document.getElementById(loadingId).innerHTML = loadingHtml;

  try {
    const sessionId = getOrCreateSessionId();
    let data = null;
    let response = null;

    try {
      console.log("📨 Sending query to /api/agent-chat...");
      // Primary Route: Google Agent Builder
      response = await fetch(`${API_BASE}/agent-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message,
          sessionId: sessionId,
          history: state.chatHistory,
        }),
      });

      if (response.ok) {
        data = await response.json();
      } else {
        throw new Error(`Agent Chat endpoint returned status code ${response.status}`);
      }
    } catch (agentErr) {
      console.warn("⚠️ Agent Builder chat failed. Falling back to Gemini /api/chat directly:", agentErr);
      
      // Fallback Route: Direct Gemini API
      response = await fetch(`${API_BASE}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: message,
          history: state.chatHistory,
        }),
      });

      if (response.ok) {
        data = await response.json();
        if (data && !data.source) {
          data.source = "gemini-fallback";
        }
      } else {
        throw new Error(`Fallback Gemini Chat returned status code ${response.status}`);
      }
    }

    // Remove loading indicator
    const loadingElement = document.getElementById(loadingId);
    if (loadingElement) {
      loadingElement.remove();
    }

    if (data && data.success) {
      const reply = data.reply || "No response from AI";
      const source = data.source || "gemini-fallback";
      
      // Render assistant response with its AI source badge
      addMessage(reply, "assistant", source);

      // Add to history
      state.chatHistory.push({ role: "assistant", content: reply });
    } else {
      addMessage(`Error: ${data ? data.error : "Unknown response format"}`, "error");
    }
  } catch (err) {
    console.error("Chat error:", err);
    // Remove loading indicator in case of network/connection error
    const loadingElement = document.getElementById(loadingId);
    if (loadingElement) {
      loadingElement.remove();
    }
    addMessage(`Error: ${err.message}`, "error");
  }
}

function addMessage(text, sender, source = null) {
  const messageEl = document.createElement("div");
  messageEl.className = `message ${sender}`;
  messageEl.textContent = text;
  messageEl.id = `msg-${state.messageCount++}`;

  // If sender is assistant and a source is provided, append a source label badge
  if (sender === "assistant" && source) {
    const badgeEl = document.createElement("span");
    badgeEl.className = "source-badge";
    if (source === "google-agent-builder") {
      badgeEl.textContent = "🤖 Google Agent";
      badgeEl.classList.add("source-google");
    } else {
      badgeEl.textContent = "⚡ Gemini";
      badgeEl.classList.add("source-gemini");
    }
    messageEl.appendChild(badgeEl);
  }

  elements.messages.appendChild(messageEl);

  // Auto-scroll to bottom
  elements.messages.scrollTop = elements.messages.scrollHeight;

  return messageEl.id;
}

// ============================================
// RANKINGS LOGIC
// ============================================
function setupRankings() {
  // Setup is in loadRankings()
}

async function loadRankings() {
  try {
    elements.rankingsList.innerHTML =
      '<div class="loading">Loading rankings...</div>';

    const response = await fetch(`${API_BASE}/rankings?limit=100`);
    const data = await response.json();

    if (!data.teams || data.teams.length === 0) {
      elements.rankingsList.innerHTML =
        '<p class="placeholder">No teams found</p>';
      return;
    }

    // Create team cards
    const html = data.teams
      .map(
        (team, idx) => `
      <div class="team-card">
        <div class="team-rank">#${idx + 1}</div>
        <div class="team-name">${team.country}</div>
        <div class="team-info">
          <div class="info-item">
            <span class="info-label">ELO Rating</span>
            <span class="info-value">${team.rating}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Rank</span>
            <span class="info-value">${team.rank}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Wins</span>
            <span class="info-value">${team.wins}</span>
          </div>
          <div class="info-item">
            <span class="info-label">Losses</span>
            <span class="info-value">${team.losses}</span>
          </div>
        </div>
        <div class="confederation">${team.confederation}</div>
      </div>
    `,
      )
      .join("");

    elements.rankingsList.innerHTML = html;
    console.log(`✅ Loaded ${data.teams.length} teams`);
  } catch (err) {
    console.error("Rankings error:", err);
    elements.rankingsList.innerHTML = `<p class="error-message">Error loading rankings: ${err.message}</p>`;
  }
}

// ============================================
// TEAM DETAILS LOGIC
// ============================================
function setupTeamDetails() {
  elements.teamSearchBtn.addEventListener("click", searchTeam);
  elements.teamSearch.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchTeam();
    }
  });
}

async function searchTeam() {
  const teamName = elements.teamSearch.value.trim();

  if (!teamName) {
    alert("Please enter a team name");
    return;
  }

  try {
    elements.teamDetails.innerHTML = '<div class="loading">Searching...</div>';

    const response = await fetch(
      `${API_BASE}/team/${encodeURIComponent(teamName)}`,
    );

    if (!response.ok) {
      elements.teamDetails.innerHTML = `<p class="error-message">Team "${teamName}" not found</p>`;
      return;
    }

    const data = await response.json();
    const team = data.current;
    const history = data.history || [];

    // Build team details HTML
    const html = `
      <div class="team-details-card">
        <div class="detail-section">
          <h3>Current Stats (2026)</h3>
          <div class="detail-row">
            <span class="detail-label">Country</span>
            <span class="detail-value">${team.country}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">ELO Rating</span>
            <span class="detail-value">${team.rating}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Rank</span>
            <span class="detail-value">#${team.rank}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Confederation</span>
            <span class="detail-value">${team.confederation}</span>
          </div>
        </div>
        
        <div class="detail-section">
          <h3>Match Statistics</h3>
          <div class="detail-row">
            <span class="detail-label">Total Matches</span>
            <span class="detail-value">${team.matches_total}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Wins</span>
            <span class="detail-value">${team.wins}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Losses</span>
            <span class="detail-value">${team.losses}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Draws</span>
            <span class="detail-value">${team.draws}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Goals For</span>
            <span class="detail-value">${team.goals_for}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">Goals Against</span>
            <span class="detail-value">${team.goals_against}</span>
          </div>
        </div>
      </div>
      
      <div class="history-chart">
        <h3>ELO Rating History (Last 10 Records)</h3>
        ${history
          .slice(-10)
          .map(
            (h) => `
          <div class="history-point">
            <span class="history-year">${h.year}</span>
            <div class="history-bar">
              <div class="history-fill" style="width: ${(h.rating / 2200) * 100}%"></div>
            </div>
            <span class="history-rating">${h.rating}</span>
          </div>
        `,
          )
          .join("")}
      </div>
    `;

    elements.teamDetails.innerHTML = html;
    console.log(`✅ Loaded team: ${team.country}`);
  } catch (err) {
    console.error("Team search error:", err);
    elements.teamDetails.innerHTML = `<p class="error-message">Error: ${err.message}</p>`;
  }
}

// ============================================
// HEAD TO HEAD LOGIC
// ============================================
function setupH2H() {
  elements.compareBtn.addEventListener("click", compareTeams);

  [elements.team1Input, elements.team2Input].forEach((input) => {
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        compareTeams();
      }
    });
  });
}

async function compareTeams() {
  const team1 = elements.team1Input.value.trim();
  const team2 = elements.team2Input.value.trim();

  if (!team1 || !team2) {
    alert("Please enter both team names");
    return;
  }

  if (team1.toLowerCase() === team2.toLowerCase()) {
    alert("Please enter two different teams");
    return;
  }

  try {
    elements.h2hResult.innerHTML =
      '<div class="loading">Comparing teams...</div>';

    const response = await fetch(
      `${API_BASE}/h2h?team1=${encodeURIComponent(team1)}&team2=${encodeURIComponent(team2)}`,
    );

    if (!response.ok) {
      elements.h2hResult.innerHTML =
        '<p class="error-message">One or both teams not found</p>';
      return;
    }

    const data = await response.json();
    const t1 = data.team1;
    const t2 = data.team2;

    const html = `
      <div class="h2h-comparison">
        <div class="h2h-team">
          <div class="h2h-team-name">${t1.country}</div>
          <div class="h2h-stat">
            <span class="stat-label">ELO Rating</span>
            <span class="stat-value">${t1.rating}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Rank</span>
            <span class="stat-value">#${t1.rank}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Wins</span>
            <span class="stat-value">${t1.wins}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Win Probability</span>
            <span class="stat-value">${t1.win_probability}</span>
          </div>
        </div>
        
        <div class="h2h-vs">
          <div class="vs-circle">⚽</div>
          <div class="win-probability">
            <div class="probability-label">Rating Difference</div>
            <div class="probability-value">Δ${data.rating_difference}</div>
          </div>
        </div>
        
        <div class="h2h-team">
          <div class="h2h-team-name">${t2.country}</div>
          <div class="h2h-stat">
            <span class="stat-label">ELO Rating</span>
            <span class="stat-value">${t2.rating}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Rank</span>
            <span class="stat-value">#${t2.rank}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Wins</span>
            <span class="stat-value">${t2.wins}</span>
          </div>
          <div class="h2h-stat">
            <span class="stat-label">Win Probability</span>
            <span class="stat-value">${t2.win_probability}</span>
          </div>
        </div>
      </div>
    `;

    elements.h2hResult.innerHTML = html;
    console.log(`✅ Compared ${t1.country} vs ${t2.country}`);
  } catch (err) {
    console.error("H2H comparison error:", err);
    elements.h2hResult.innerHTML = `<p class="error-message">Error: ${err.message}</p>`;
  }
}

// ============================================
// THEME TOGGLE
// ============================================
function setupTheme() {
  const savedTheme = localStorage.getItem("theme") || "dark";
  if (savedTheme === "light") {
    toggleTheme();
  }

  elements.themeBtn.addEventListener("click", toggleTheme);
}

function toggleTheme() {
  state.isDarkMode = !state.isDarkMode;

  if (state.isDarkMode) {
    document.body.classList.remove("light-mode");
    elements.themeBtn.textContent = "🌙 Dark Mode";
    localStorage.setItem("theme", "dark");
  } else {
    document.body.classList.add("light-mode");
    elements.themeBtn.textContent = "☀️ Light Mode";
    localStorage.setItem("theme", "light");
  }

  console.log(`🎨 Theme changed to ${state.isDarkMode ? "dark" : "light"}`);
}

console.log("✅ All scripts loaded successfully");