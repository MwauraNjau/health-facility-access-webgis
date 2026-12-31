// Health Facility Access Web GIS - Leaflet static GeoJSON version
// Data are served from GitHub Pages; no GeoServer/WFS/WMS connection is required.

const DATA = "./data/";
const map = L.map("map").setView([-1.2, 37.8], 6);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const statusEl = document.getElementById("status");
const filterEl = document.getElementById("facilityFilter");

function setStatus(message) {
  if (statusEl) statusEl.textContent = message;
}

function valueOf(properties, names, fallback = "") {
  const p = properties || {};
  const keys = Object.keys(p);
  for (const name of names) {
    const key = keys.find(k => k.toLowerCase() === name.toLowerCase());
    if (key !== undefined && p[key] !== null && p[key] !== "") return p[key];
  }
  return fallback;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function facilityType(p) {
  const raw = [
    valueOf(p, ["healthcare", "healthca_1"]),
    valueOf(p, ["amenity"]),
    valueOf(p, ["name", "name_en", "name_latin"])
  ].join(" ").toLowerCase();

  if (/hospital/.test(raw)) return "Hospital";
  if (/health.?cent(re|er)/.test(raw)) return "Health Centre";
  if (/dispensary/.test(raw)) return "Dispensary";
  if (/clinic|medical.?centre|medical.?center/.test(raw)) return "Clinic";
  return "Other";
}

const facilityColours = {
  "Hospital": "#d62828",
  "Health Centre": "#277da1",
  "Dispensary": "#2a9d55",
  "Clinic": "#f4a261",
  "Other": "#8e44ad"
};

function facilityPopup(p) {
  const name = valueOf(p, ["name", "name_en", "name_latin"], "Unnamed facility");
  const county = valueOf(p, ["adm1_name", "county", "county_name"], "Not recorded");
  const subcounty = valueOf(p, ["adm2_name", "subcounty", "subcounty_name"], "Not recorded");
  const operator = valueOf(p, ["operator_t", "operator", "operator_type"], "Not recorded");
  return `<div class="popup-card"><b>${esc(name)}</b><br>
    <b>Type:</b> ${esc(facilityType(p))}<br>
    <b>County:</b> ${esc(county)}<br>
    <b>Subcounty:</b> ${esc(subcounty)}<br>
    <b>Operator:</b> ${esc(operator)}</div>`;
}

function accessStyle(feature) {
  const p = feature.properties || {};
  const n = Number(valueOf(p, ["pct_undrsv"], NaN));
  let fill = "#d9d9d9";
  if (Number.isFinite(n)) {
    if (n <= 20) fill = "#edf8e9";
    else if (n <= 40) fill = "#bae4b3";
    else if (n <= 60) fill = "#74c476";
    else if (n <= 80) fill = "#31a354";
    else fill = "#006d2c";
  }
  return { color: "#52616b", weight: 1, fillColor: fill, fillOpacity: 0.65 };
}

function accessPopup(p) {
  const subcounty = valueOf(p, ["adm2_name", "subcounty", "subcounty_name"], "Subcounty not recorded");
  const pct = valueOf(p, ["pct_undrsv"], "Not recorded");
  return `<b>${esc(subcounty)}</b><br>Underserved: ${esc(pct)}${pct === "Not recorded" ? "" : "%"}`;
}

function polygonPopup(p) {
  const county = valueOf(p, ["adm1_name", "county", "county_name", "name"], "Area");
  return `<b>${esc(county)}</b>`;
}

async function loadGeoJSON(filename) {
  const response = await fetch(DATA + filename, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
  return response.json();
}

async function startMap() {
  setStatus("Loading map data…");
  try {
    const [facilitiesData, countiesData, accessData, underservedData] = await Promise.all([
      loadGeoJSON("health_facilities.geojson"),
      loadGeoJSON("county_boundaries.geojson"),
      loadGeoJSON("subcounty_access.geojson"),
      loadGeoJSON("underserved_areas.geojson")
    ]);

    const countiesLayer = L.geoJSON(countiesData, {
      style: { color: "#263238", weight: 2, fillColor: "#ffffff", fillOpacity: 0.03 },
      onEachFeature: (f, layer) => layer.bindPopup(polygonPopup(f.properties))
    });

    const accessLayer = L.geoJSON(accessData, {
      style: accessStyle,
      onEachFeature: (f, layer) => layer.bindPopup(accessPopup(f.properties || {}))
    });

    const underservedLayer = L.geoJSON(underservedData, {
      style: { color: "#b71c1c", weight: 1.5, fillColor: "#ef5350", fillOpacity: 0.48 },
      onEachFeature: (f, layer) => layer.bindPopup(polygonPopup(f.properties || {}) + "<br><b>Underserved area</b>")
    });

    const facilitiesLayer = L.geoJSON(facilitiesData, {
      pointToLayer: (feature, latlng) => {
        const type = facilityType(feature.properties || {});
        return L.circleMarker(latlng, {
          radius: 6, color: "#ffffff", weight: 1.2,
          fillColor: facilityColours[type], fillOpacity: 0.95
        });
      },
      onEachFeature: (feature, layer) => {
        layer.bindPopup(facilityPopup(feature.properties || {}));
        layer.featureType = facilityType(feature.properties || {});
      }
    });

    facilitiesLayer.addTo(map);
    accessLayer.addTo(map);
    countiesLayer.addTo(map);
    underservedLayer.addTo(map);

    const overlays = {
      "Health facilities": facilitiesLayer,
      "Subcounty underserved percentage": accessLayer,
      "Underserved areas": underservedLayer,
      "County boundaries": countiesLayer
    };
    L.control.layers(null, overlays, { collapsed: false }).addTo(map);

    if (filterEl) {
      filterEl.innerHTML = `
        <option value="all">All facility types</option>
        <option value="Hospital">Hospitals</option>
        <option value="Health Centre">Health Centres</option>
        <option value="Dispensary">Dispensaries</option>
        <option value="Clinic">Clinics</option>
        <option value="Other">Other facilities</option>`;
      filterEl.addEventListener("change", () => {
        const selected = filterEl.value;
        facilitiesLayer.eachLayer(layer => {
          const show = selected === "all" || layer.featureType === selected;
          layer.setStyle({
            opacity: show ? 1 : 0,
            fillOpacity: show ? 0.95 : 0,
            radius: show ? 6 : 0
          });
        });
      });
    }

    const legend = L.control({ position: "bottomright" });
    legend.onAdd = () => {
      const div = L.DomUtil.create("div", "info legend");
      div.style.cssText = "background:white;padding:10px 12px;border-radius:5px;box-shadow:0 1px 5px #777;line-height:1.6;font:12px Arial";
      div.innerHTML = "<b>Health facilities</b><br>" +
        Object.entries(facilityColours).map(([name, colour]) =>
          `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${colour};margin-right:6px"></span>${name}`
        ).join("<br>") +
        "<hr style='margin:6px 0'><b>Underserved (%)</b><br>" +
        [["#edf8e9","0–20"],["#bae4b3","21–40"],["#74c476","41–60"],["#31a354","61–80"],["#006d2c","81–100"]]
          .map(([colour, label]) => `<span style="display:inline-block;width:13px;height:10px;background:${colour};margin-right:6px"></span>${label}`)
          .join("<br>") +
        "<br><span style='display:inline-block;width:13px;height:10px;background:#ef5350;margin-right:6px'></span>Underserved areas";
      return div;
    };
    legend.addTo(map);

    const bounds = countiesLayer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [20, 20] });
    else if (facilitiesLayer.getBounds().isValid()) map.fitBounds(facilitiesLayer.getBounds(), { padding: [20, 20] });

    const facilityCount = facilitiesLayer.getLayers().length;
    setStatus(`Loaded ${facilityCount} health facilities and all 4 GIS layers.`);
  } catch (error) {
    console.error(error);
    setStatus("Could not load one or more GeoJSON files. Check the data/ filenames and GitHub Pages deployment.");
    alert(`Map data loading error:\n${error.message}`);
  }
}

startMap();
