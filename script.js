
// ==================================================
// 1. GeoServer service settings
// ==================================================

const GEOSERVER = "https://exemption-developing-weddings-say.trycloudflare.com/geoserver";
const WORKSPACE = "health_access";

const WMS_URL = `${GEOSERVER}/${WORKSPACE}/wms`;

const FACILITIES_WFS =
    `${GEOSERVER}/${WORKSPACE}/ows?service=WFS` +
    `&version=1.1.0&request=GetFeature` +
    `&typeName=health_access:projected_health_facilities` +
    `&outputFormat=application/json` +
    `&srsName=EPSG:4326`;

// ==================================================
// 2. Initialise map
// ==================================================

const map = L.map("map").setView([-1.2, 37.8], 6);

const osm = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19
    }
).addTo(map);

// ==================================================
// 3. GeoServer WMS layers
// ==================================================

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

// ==================================================
// 4. Layer control - declare before loading facilities
// ==================================================

const baseMaps = {
    "OpenStreetMap": osm
};

const overlayMaps = {
    "Subcounty access choropleth": subcountyLayer,
    "Underserved areas": underservedLayer,
    "County boundaries": countyLayer
};

const layerControl = L.control.layers(
    baseMaps,
    overlayMaps,
    { collapsed: false }
).addTo(map);

// ==================================================
// 5. Facility classification
// ==================================================

function getProperty(properties, candidates) {
    for (const key of candidates) {
        const value = properties[key];

        if (
            value !== undefined &&
            value !== null &&
            String(value).trim() !== ""
        ) {
            return String(value).trim();
        }
    }

    return "Not available";
}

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

// ==================================================
// 6. Create coloured facility markers
// ==================================================

function makeFacilityMarker(feature, latlng) {

    const type = facilityType(feature.properties || {});

    return L.circleMarker(latlng, {
        radius: 8,
        fillColor: facilityColour(type),
        color: "#ffffff",
        weight: 2,
        opacity: 1,
        fillOpacity: 1
    });
}

// ==================================================
// 7. Facility popup
// ==================================================

function facilityPopup(feature) {

    const p = feature.properties || {};

    const name = getProperty(p, [
        "name", "name_en", "name_latin"
    ]);

    const type = facilityType(p);

    const subcounty = getProperty(p, [
        "adm2_name", "subcounty", "sub_county"
    ]);

    const county = getProperty(p, [
        "adm1_name", "county"
    ]);

    const operator = getProperty(p, [
        "operator_t"
    ]);

    return `
        <div>
            <strong>${name}</strong><br>
            <b>Facility type:</b> ${type}<br>
            <b>Subcounty:</b> ${subcounty}<br>
            <b>County:</b> ${county}<br>
            <b>Operator:</b> ${operator}
        </div>
    `;
}

// ==================================================
// 8. Load health facilities from public GeoServer
// ==================================================

let facilitiesLayer = L.geoJSON(null, {
    pointToLayer: makeFacilityMarker,

    onEachFeature: function(feature, layer) {
        layer.bindPopup(facilityPopup(feature));
    }
}).addTo(map);

let allFacilitiesData = [];

layerControl.addOverlay(
    facilitiesLayer,
    "Health facilities (WFS)"
);

const filter = document.getElementById("facilityFilter");
const status = document.getElementById("status");

fetch(FACILITIES_WFS)

    .then(response => {
        if (!response.ok) {
            throw new Error("WFS HTTP error: " + response.status);
        }

        return response.json();
    })

    .then(data => {

        allFacilitiesData = data.features || [];

        console.log(
            "Health facilities received:",
            allFacilitiesData.length
        );

        if (allFacilitiesData.length === 0) {
            throw new Error("GeoServer returned no facility records.");
        }

        facilitiesLayer.addData({
            type: "FeatureCollection",
            features: allFacilitiesData
        });

        // Zoom to the loaded facility locations.
        const bounds = facilitiesLayer.getBounds();

        if (bounds.isValid()) {
            map.fitBounds(bounds.pad(0.15));
        }

        status.textContent =
            allFacilitiesData.length + " health facilities loaded";

        // ==================================================
        // 9. Facility type filter
        // ==================================================

        filter.addEventListener("change", function() {

            const selected = this.value;

            facilitiesLayer.clearLayers();

            const filtered = allFacilitiesData.filter(feature => {

                const type = facilityType(
                    feature.properties || {}
                );

                return selected === "all" || type === selected;
            });

            facilitiesLayer.addData({
                type: "FeatureCollection",
                features: filtered
            });

            status.textContent =
                filtered.length + " facilities displayed";

            console.log(
                "Facilities displayed:",
                filtered.length
            );
        });

    })

    .catch(error => {

        console.error("Facility loading error:", error);

        status.textContent =
            "Facility loading failed: " + error.message;
    });

// ==================================================
// 10. Legend
// ==================================================

const legend = L.control({
    position: "bottomright"
});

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
        <i style="background:#d62828;border-radius:50%"></i> Hospital<br>
        <i style="background:#277da1;border-radius:50%"></i> Health centre<br>
        <i style="background:#2a9d55;border-radius:50%"></i> Dispensary<br>
        <i style="background:#f4a261;border-radius:50%"></i> Clinic<br>
        <i style="background:#8e44ad;border-radius:50%"></i> Other
    `;

    L.DomEvent.disableClickPropagation(div);

    return div;
};

legend.addTo(map);

