// Health Facility Access Web GIS - OpenLayers static GeoJSON version
// Data are served from ../data/ on GitHub Pages; no GeoServer/WFS/WMS is required.

const DATA = "../data/";
const statusEl = document.getElementById("facility-status");
const popupElement = document.getElementById("popup");
const popupContent = document.getElementById("popup-content");
const popupCloser = document.getElementById("popup-closer");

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

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function facilityStyle(feature) {
  const type = facilityType(feature.getProperties());
  return new ol.style.Style({
    image: new ol.style.Circle({
      radius: 6,
      fill: new ol.style.Fill({ color: facilityColours[type] }),
      stroke: new ol.style.Stroke({ color: "#ffffff", width: 1.5 })
    })
  });
}

function accessStyle(feature) {
  const p = feature.getProperties();
  const n = Number(valueOf(p, ["pct_undrsv"], NaN));
  let fill = "#d9d9d9";
  if (Number.isFinite(n)) {
    if (n <= 20) fill = "#edf8e9";
    else if (n <= 40) fill = "#bae4b3";
    else if (n <= 60) fill = "#74c476";
    else if (n <= 80) fill = "#31a354";
    else fill = "#006d2c";
  }
  return new ol.style.Style({
    stroke: new ol.style.Stroke({ color: "#52616b", width: 1 }),
    fill: new ol.style.Fill({ color: fill })
  });
}

function underservedStyle() {
  return new ol.style.Style({
    stroke: new ol.style.Stroke({ color: "#b71c1c", width: 1.5 }),
    fill: new ol.style.Fill({ color: "rgba(239,83,80,0.48)" })
  });
}

function countyStyle() {
  return new ol.style.Style({
    stroke: new ol.style.Stroke({ color: "#263238", width: 2 }),
    fill: new ol.style.Fill({ color: "rgba(255,255,255,0.03)" })
  });
}

const facilitiesSource = new ol.source.Vector();
const accessSource = new ol.source.Vector();
const underservedSource = new ol.source.Vector();
const countiesSource = new ol.source.Vector();

const facilitiesLayer = new ol.layer.Vector({ source: facilitiesSource, style: facilityStyle, visible: true });
const accessLayer = new ol.layer.Vector({ source: accessSource, style: accessStyle, visible: true });
const underservedLayer = new ol.layer.Vector({ source: underservedSource, style: underservedStyle, visible: true });
const countiesLayer = new ol.layer.Vector({ source: countiesSource, style: countyStyle, visible: true });

const map = new ol.Map({
  target: "map",
  layers: [
    new ol.layer.Tile({ source: new ol.source.OSM() }),
    accessLayer,
    underservedLayer,
    countiesLayer,
    facilitiesLayer
  ],
  view: new ol.View({
    center: ol.proj.fromLonLat([37.8, -1.2]),
    zoom: 6
  })
});

const overlay = popupElement ? new ol.Overlay({
  element: popupElement,
  autoPan: { animation: { duration: 250 } }
}) : null;
if (overlay) map.addOverlay(overlay);

if (popupCloser) {
  popupCloser.onclick = () => {
    if (overlay) overlay.setPosition(undefined);
    popupCloser.blur();
    return false;
  };
}

function showPopup(feature, coordinate) {
  if (!overlay || !popupContent) return;
  const p = feature.getProperties();
  const isFacility = feature === feature.get(".__facilityMarker");
  const name = valueOf(p, ["name", "name_en", "name_latin"], "Unnamed feature");
  const county = valueOf(p, ["adm1_name", "county", "county_name"], "Not recorded");
  const subcounty = valueOf(p, ["adm2_name", "subcounty", "subcounty_name"], "Not recorded");
  const type = facilityType(p);
  const pct = valueOf(p, ["pct_undrsv"], "");
  const operator = valueOf(p, ["operator_t", "operator", "operator_type"], "Not recorded");

  if (pct !== "") {
    popupContent.innerHTML = `<b>${escapeHTML(valueOf(p, ["adm2_name"], name))}</b><br>Underserved: ${escapeHTML(pct)}%`;
  } else if (p.__layerType === "underserved") {
    popupContent.innerHTML = `<b>${escapeHTML(county)}</b><br>Underserved area`;
  } else if (p.__layerType === "county") {
    popupContent.innerHTML = `<b>${escapeHTML(county)}</b>`;
  } else {
    popupContent.innerHTML = `<b>${escapeHTML(name)}</b><br>
      <b>Type:</b> ${escapeHTML(type)}<br>
      <b>County:</b> ${escapeHTML(county)}<br>
      <b>Subcounty:</b> ${escapeHTML(subcounty)}<br>
      <b>Operator:</b> ${escapeHTML(operator)}`;
  }
  overlay.setPosition(coordinate);
}

function markLayer(features, type) {
  features.forEach(feature => feature.set("__layerType", type));
}

async function loadGeoJSON(filename, source, type) {
  const response = await fetch(DATA + filename, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
  const json = await response.json();
  const features = new ol.format.GeoJSON().readFeatures(json, {
    dataProjection: "EPSG:4326",
    featureProjection: "EPSG:3857"
  });
  markLayer(features, type);
  source.addFeatures(features);
  return features.length;
}

function connectCheckbox(id, layer) {
  const checkbox = document.getElementById(id);
  if (checkbox) {
    checkbox.checked = true;
    checkbox.addEventListener("change", () => layer.setVisible(checkbox.checked));
  }
}

connectCheckbox("subcountyToggle", accessLayer);
connectCheckbox("facilityToggle", facilitiesLayer);
connectCheckbox("underservedToggle", underservedLayer);
connectCheckbox("countyToggle", countiesLayer);

function addFacilityFilter() {
  let select = document.getElementById("facilityFilter");
  if (!select) {
    const target = document.getElementById("map");
    select = document.createElement("select");
    select.id = "facilityFilter";
    select.setAttribute("aria-label", "Filter health facilities by type");
    select.style.cssText = "position:absolute;z-index:1000;top:12px;left:55px;padding:7px;background:white;border:1px solid #888;border-radius:4px";
    target.parentElement.style.position = "relative";
    target.parentElement.appendChild(select);
  }
  select.innerHTML = `
    <option value="all">All facility types</option>
    <option value="Hospital">Hospitals</option>
    <option value="Health Centre">Health Centres</option>
    <option value="Dispensary">Dispensaries</option>
    <option value="Clinic">Clinics</option>
    <option value="Other">Other facilities</option>`;
  select.addEventListener("change", () => {
    const chosen = select.value;
    facilitiesLayer.setStyle(feature => {
      const show = chosen === "all" || facilityType(feature.getProperties()) === chosen;
      return show ? facilityStyle(feature) : new ol.style.Style({});
    });
  });
}

function addLegend() {
  const legend = document.getElementById("map-legend");
  if (!legend) return;
  legend.innerHTML = `<b>Health facilities</b><br>
    ${Object.entries(facilityColours).map(([name, colour]) =>
      `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${colour};margin-right:6px"></span>${name}`
    ).join("<br>")}
    <hr><b>Underserved (%)</b><br>
    ${[["#edf8e9","0–20"],["#bae4b3","21–40"],["#74c476","41–60"],["#31a354","61–80"],["#006d2c","81–100"]]
      .map(([colour, label]) => `<span style="display:inline-block;width:13px;height:10px;background:${colour};margin-right:6px"></span>${label}`)
      .join("<br>")}
    <br><span style="display:inline-block;width:13px;height:10px;background:#ef5350;margin-right:6px"></span>Underserved areas`;
}

function zoomToCounty(extent) {
  map.getView().fit(ol.proj.transformExtent(extent, "EPSG:4326", "EPSG:3857"), {
    padding: [45, 45, 45, 45], duration: 500, maxZoom: 12
  });
}

const countyButtons = [
  ["mombasaBtn", [39.50, -4.20, 39.90, -3.80]],
  ["kisiiBtn", [34.60, -1.00, 35.10, -0.50]],
  ["isioloBtn", [37.70, 0.00, 39.20, 1.50]]
];
countyButtons.forEach(([id, extent]) => {
  const button = document.getElementById(id);
  if (button) button.addEventListener("click", () => zoomToCounty(extent));
});

map.on("singleclick", event => {
  let found = false;
  map.forEachFeatureAtPixel(event.pixel, (feature, layer) => {
    if (!layer || ![facilitiesLayer, accessLayer, underservedLayer, countiesLayer].includes(layer)) return false;
    showPopup(feature, event.coordinate);
    found = true;
    return true;
  }, { hitTolerance: 5 });
  if (!found && overlay) overlay.setPosition(undefined);
});

async function startMap() {
  setStatus("Loading map data…");
  try {
    const counts = await Promise.all([
      loadGeoJSON("health_facilities.geojson", facilitiesSource, "facility"),
      loadGeoJSON("county_boundaries.geojson", countiesSource, "county"),
      loadGeoJSON("subcounty_access.geojson", accessSource, "access"),
      loadGeoJSON("underserved_areas.geojson", underservedSource, "underserved")
    ]);

    addFacilityFilter();
    addLegend();

    const extent = countiesSource.getExtent();
    if (extent && extent.every(Number.isFinite)) {
      map.getView().fit(extent, { padding: [35, 35, 35, 35], maxZoom: 9 });
    }
    setStatus(`Loaded ${counts[0]} health facilities and all 4 GIS layers.`);
  } catch (error) {
    console.error(error);
    setStatus("Could not load one or more GeoJSON files. Check the data/ filenames and GitHub Pages deployment.");
    alert(`Map data loading error:\n${error.message}`);
  }
}

startMap();

