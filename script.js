const API_KEY = "ADD_YOUR_API_KEY";

const BASE_URL = "https://api.openweathermap.org/data/2.5/weather";
const DEFAULT_CITY = "London";
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes, per the Phase 3 caching spec

// ---------------------------------------------
// DOM REFERENCES
// ---------------------------------------------
const els = {
  form: document.getElementById("searchForm"),
  input: document.getElementById("cityInput"),
  geoBtn: document.getElementById("geoBtn"),

  loading: document.getElementById("loadingState"),
  error: document.getElementById("errorState"),
  errorMessage: document.getElementById("errorMessage"),
  data: document.getElementById("dataState"),

  icon: document.getElementById("weatherIcon"),
  temp: document.getElementById("temp"),
  condition: document.getElementById("condition"),
  place: document.getElementById("placeName"),
  updated: document.getElementById("updatedAt"),
  feelsLike: document.getElementById("feelsLike"),
  humidity: document.getElementById("humidity"),
  wind: document.getElementById("wind"),
  pressure: document.getElementById("pressure"),
};

// ---------------------------------------------
// UI STATE HELPERS
// ---------------------------------------------
function showLoading() {
  els.loading.hidden = false;
  els.error.hidden = true;
  els.data.hidden = true;
}

function showError(message) {
  els.loading.hidden = true;
  els.error.hidden = false;
  els.data.hidden = true;
  els.errorMessage.textContent = message;
}

function showData() {
  els.loading.hidden = true;
  els.error.hidden = true;
  els.data.hidden = false;
}

// ----------------------------------------------------
// THEME (Phase 3 — stateful background per condition)
// ----------------------------------------------------
const THEME_CLASSES = [
  "theme-clear",
  "theme-clouds",
  "theme-rain",
  "theme-thunderstorm",
  "theme-snow",
  "theme-mist",
  "theme-default",
];

function themeFromCondition(main) {
  const key = (main || "").toLowerCase();
  if (key.includes("clear")) return "theme-clear";
  if (key.includes("cloud")) return "theme-clouds";
  if (key.includes("thunder")) return "theme-thunderstorm";
  if (key.includes("rain") || key.includes("drizzle")) return "theme-rain";
  if (key.includes("snow")) return "theme-snow";
  if (["mist", "fog", "haze", "smoke", "dust"].some((w) => key.includes(w))) return "theme-mist";
  return "theme-default";
}

function applyTheme(main) {
  document.body.classList.remove(...THEME_CLASSES);
  document.body.classList.add(themeFromCondition(main));
}

// ---------------------------------------------
// RENDER
// ---------------------------------------------
function renderWeather(payload) {
  const main = payload.main;
  const wind = payload.wind || { speed: 0 };
  const condition = (payload.weather && payload.weather[0]) || {
    description: "unknown",
    icon: "01d",
    main: "",
  };

  els.temp.textContent = `${Math.round(main.temp)}°C`;
  els.condition.textContent = condition.description.replace(/\b\w/g, (c) => c.toUpperCase());
  els.place.textContent = payload.sys && payload.sys.country
    ? `${payload.name}, ${payload.sys.country}`
    : payload.name;
  els.updated.textContent = `Updated ${new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  els.feelsLike.textContent = `${Math.round(main.feels_like)}°C`;
  els.humidity.textContent = `${main.humidity}%`;
  els.wind.textContent = `${wind.speed} m/s`;
  els.pressure.textContent = `${main.pressure} hPa`;

  els.icon.src = `https://openweathermap.org/img/wn/${condition.icon}@2x.png`;
  els.icon.alt = condition.description;

  applyTheme(condition.main);
  showData();
}

// ---------------------------------------------
// CACHING (Phase 3 — localStorage, 10 minute TTL)
// ---------------------------------------------
function cacheKey(kind, value) {
  return `weathercast:${kind}:${value}`;
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const entry = JSON.parse(raw);
    if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    // Corrupt entry or localStorage unavailable — treat as a cache miss.
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), data }));
  } catch {

  }
}

// ------------------------------------------------------------
// NETWORK (Phase 1/2 — fetch + async/await + try/catch)
// ------------------------------------------------------------

async function fetchWeatherByCity(city) {
  const key = cacheKey("city", city.trim().toLowerCase());
  const cached = readCache(key);
  if (cached) {
    renderWeather(cached);
    return;
  }

  showLoading();
  try {
    const url = `${BASE_URL}?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`;
    const response = await fetch(url);

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error("City not found. Please check the spelling and try again.");
      }
      if (response.status === 401) {
        throw new Error("The API key was rejected. Double-check the key in script.js.");
      }
      throw new Error("Something went wrong while fetching the weather. Please try again shortly.");
    }

    const payload = await response.json();
    writeCache(key, payload);
    renderWeather(payload);
  } catch (err) {
    showError(err.message || "Unable to reach the weather service.");
  }
}

async function fetchWeatherByCoords(lat, lon) {
  const key = cacheKey("coords", `${lat.toFixed(2)},${lon.toFixed(2)}`);
  const cached = readCache(key);
  if (cached) {
    renderWeather(cached);
    return;
  }

  showLoading();
  try {
    const url = `${BASE_URL}?lat=${lat}&lon=${lon}&appid=${API_KEY}&units=metric`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Could not load weather for your location. Try searching a city instead.");
    }

    const payload = await response.json();
    writeCache(key, payload);
    renderWeather(payload);
  } catch (err) {
    showError(err.message || "Unable to reach the weather service.");
  }
}

// -------------------------------------------------
// GEOLOCATION (Phase 3)
// -------------------------------------------------
function loadByGeolocation(onDenied) {
  if (!navigator.geolocation) {
    onDenied();
    return;
  }

  showLoading();
  navigator.geolocation.getCurrentPosition(
    (position) => {
      fetchWeatherByCoords(position.coords.latitude, position.coords.longitude);
    },
    () => {
      onDenied();
    },
    { timeout: 8000 }
  );
}

// ---------------------------------------------
// EVENTS
// ---------------------------------------------
els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const city = els.input.value.trim();
  if (!city) return;
  fetchWeatherByCity(city);
});

els.geoBtn.addEventListener("click", () => {
  loadByGeolocation(() => showError("Location access was denied. Try searching a city instead."));
});

// ---------------------------------------------
// INIT
// ---------------------------------------------

(function init() {
  if (API_KEY === "YOUR_OPENWEATHERMAP_API_KEY") {
    showError("Add your free OpenWeatherMap API key in script.js (see the CONFIGURATION comment at the top) to start fetching live weather.");
    return;
  }

  loadByGeolocation(() => fetchWeatherByCity(DEFAULT_CITY));
})();
