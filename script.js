// --------------------------------------------------
// 1. GeoServer service settings
// --------------------------------------------------

const GEOSERVER = "https://faqs-fashion-transmitted-terrain.trycloudflare.com/geoserver";
const WORKSPACE = "health_access";

const WMS_URL = `${GEOSERVER}/${WORKSPACE}/wms`;

const FACILITIES_WFS =
    `${GEOSERVER}/${WORKSPACE}/ows?service=WFS` +
    `&version=1.1.0&request=GetFeature` +
    `&typeName=health_access:projected_health_facilities` +
    `&outputFormat=application/json` +
    `&srsName=EPSG:4326`;

// --------------------------------------------------
// 2. Initialise Leaflet map
// --------------------------------------------------

const map = L.map("map").setView([-1.2, 37.8], 6);

const osm = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
    }
).addTo(map);

// --------------------------------------------------
// 3. GeoServer WMS layers
// --------------------------------------------------

const subcountyLayer = L.tileLayer.wms(WMS_URL, {
    layers: "health_access:subcounties_access3counties",
    format: "image/png",
    transparent: true,
    version: "1.1.1"
}).addTo(map);

const underservedLayer = L.tileLayer.wms(WMS_URL, {
    layers: "health_access:underserved_areas_3counties",
    format: "image/png",
    transparent: true,
    version: "1.1.1"
});

const countyLayer = L.tileLayer.wms(WMS_URL, {
    layers: "health_access:projected_county_boundaries",
    format: "image/png",
    transparent: true,
    version: "1.1.1"
});

// --------------------------------------------------
// 4. Facility marker colours
// --------------------------------------------------

function getProperty(properties, candidates) {
    for (const key of candidates) {
        if (
            properties[key] !== undefined &&
            properties[key] !== null &&
            String(properties[key]).trim() !== ""
        ) {
            return String(properties[key]).trim();
        }
    }

    return "Not available";
}

// Classify facilities using their actual GeoJSON fields.
function facilityType(properties) {

    const name = getProperty(properties, [
        "name", "name_en", "name_latin"
    ]).toLowerCase();

    const amenity = getProperty(properties, [
        "amenity"
    ]).toLowerCase();

    const healthcare = getProperty(properties, [
        "healthcare", "healthca_1"
    ]).toLowerCase();

    // Check facility names first because some source tags
    // do not accurately describe the named facility.
    if (name.includes("dispensary")) return "Dispensary";

    if (
        name.includes("health centre") ||
        name.includes("health center")
    ) return "Health Centre";

    if (name.includes("hospital")) return "Hospital";

    if (
        name.includes("clinic") ||
        name.includes("medical centre") ||
        name.includes("medical center")
    ) return "Clinic";

    // Use the actual GeoServer classification fields.
    if (
        amenity === "hospital" ||
        healthcare === "hospital"
    ) return "Hospital";

    if (
        amenity === "clinic" ||
        healthcare === "clinic"
    ) return "Clinic";

    if (
        healthcare === "general" ||
        healthcare === "counselling"
    ) return "Health Centre";

    return "Other";
}

// Give each category a different colour.
function facilityColour(type) {

    const colours = {
        "Hospital": "#d62828",
        "Health Centre": "#277da1",
        "Dispensary": "#2a9d55",
        "Clinic": "#f4a261",
        "Other": "#8e44ad"
    };

    return colours[type] || "#8e44ad";
}

// Create the facility marker.
function makeFacilityMarker(feature, latlng) {

    const type = facilityType(feature.properties || {});

    return L.marker(latlng, {
        icon: L.divIcon({
            className: "",
            html: `<div class="facility-marker"
                style="background:${facilityColour(type)}"></div>`,
            iconSize: [13, 13],
            iconAnchor: [6, 6]
        })
    });
}


// --------------------------------------------------
// 5. Load health facilities using WFS GeoJSON
// --------------------------------------------------

let facilitiesLayer;
let allFacilitiesData = [];

fetch(FACILITIES_WFS)

    .then(response => {
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return response.json();
    })

    .then(data => {

        allFacilitiesData = data.features || [];

        // Create the facility layer.
        facilitiesLayer = L.geoJSON(null, {

            pointToLayer: makeFacilityMarker,

            onEachFeature: function(feature, layer) {

                const p = feature.properties || {};

                const name = getProperty(p, [
                    "name", "name_en", "name_latin"
                ]);

                const type = facilityType(p);

                const ownership = getProperty(p, [
                    "ownership", "owner",
                    "facility_ownership"
                ]);

                const subcounty = getProperty(p, [
                    "adm2_name", "subcounty",
                    "sub_county"
                ]);

                layer.bindPopup(`
                    <h3>${name}</h3>
                    <b>Facility type:</b> ${type}<br>
                    <b>Ownership:</b> ${ownership}<br>
                    <b>Subcounty:</b> ${subcounty}
                `);
            }

        }).addTo(map);

        // Add the facility layer to the layer control.
        layerControl.addOverlay(
            facilitiesLayer,
            "Health facilities (WFS)"
        );

        // Initially display all facilities.
        facilitiesLayer.addData({
            type: "FeatureCollection",
            features: allFacilitiesData
        });

        // Populate the facility-type dropdown.
        const filter = document.getElementById("facilityFilter");

        if (filter) {

            filter.addEventListener("change", function() {

                const selected = this.value;

                facilitiesLayer.clearLayers();

                const filteredFeatures = allFacilitiesData.filter(
                    feature => {
                        const type = facilityType(
                            feature.properties || {}
                        );

                        return selected === "all" ||
                               type === selected;
                    }
                );

                facilitiesLayer.addData({
                    type: "FeatureCollection",
                    features: filteredFeatures
                });
            });
        }

        document.getElementById("status").textContent =
            `${allFacilitiesData.length} health facilities loaded`;

        console.log("Facilities loaded:", allFacilitiesData.length);

    })

    .catch(error => {

        document.getElementById("status").textContent =
            "Could not load facilities: " + error.message;

        console.error("WFS error:", error);
    });


// --------------------------------------------------
// 6. Layer control
// --------------------------------------------------

const baseMaps = {
    "OpenStreetMap": osm
};

const overlayMaps = {
    "Subcounty access choropleth": subcountyLayer,
    "Underserved areas": underservedLayer,
    "County boundaries": countyLayer
};

const layerControl = L.control.layers(baseMaps, overlayMaps, {
    collapsed: false
}).addTo(map);

// --------------------------------------------------
// 7. Legend
// --------------------------------------------------

const legend = L.control({ position: "bottomright" });

legend.onAdd = function() {

    const div = L.DomUtil.create("div", "legend");

    div.innerHTML = `
        <strong>Percentage underserved</strong><br>
        <i style="background:#238b45"></i> 0–10%<br>
        <i style="background:#a1d76a"></i> 10–20%<br>
        <i style="background:#fee08b"></i> 20–30%<br>
        <i style="background:#f46d43"></i> 30–40%<br>
        <i style="background:#d73027"></i> Above 40%
        <hr>
        <strong>Health facilities</strong><br>
        <i style="background:#d62828"></i> Hospital<br>
        <i style="background:#277da1"></i> Health centre<br>
        <i style="background:#2a9d55"></i> Dispensary<br>
        <i style="background:#f4a261"></i> Clinic
    `;

    return div;
};

legend.addTo(map);
