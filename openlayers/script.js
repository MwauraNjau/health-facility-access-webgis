// --------------------------------------------------
// 1. GeoServer settings
// --------------------------------------------------

const GEOSERVER =
    "https://exemption-developing-weddings-say.trycloudflare.com/geoserver";

const WMS_URL = `${GEOSERVER}/health_access/wms`;

const WFS_URL = `${GEOSERVER}/ows`;

const SUBCOUNTY =
    "health_access:subcounties_access3counties";

const FACILITIES =
    "health_access:projected_health_facilities";

const UNDERSERVED =
    "health_access:underserved_areas_3counties";

const COUNTIES =
    "health_access:projected_county_boundaries";


// --------------------------------------------------
// 2. OpenStreetMap basemap
// --------------------------------------------------

const osmLayer = new ol.layer.Tile({
    source: new ol.source.OSM()
});


// --------------------------------------------------
// 3. Subcounty WMS layer
// --------------------------------------------------

const subcountyLayer = new ol.layer.Tile({
    source: new ol.source.TileWMS({
        url: WMS_URL,
        params: {
            LAYERS: SUBCOUNTY,
            TILED: true
        },
        serverType: "geoserver",
        crossOrigin: "anonymous"
    }),
    visible: true
});


// --------------------------------------------------
// 4. Underserved areas WMS layer
// --------------------------------------------------

const underservedLayer = new ol.layer.Tile({
    source: new ol.source.TileWMS({
        url: WMS_URL,
        params: {
            LAYERS: UNDERSERVED,
            TILED: true
        },
        serverType: "geoserver",
        crossOrigin: "anonymous"
    }),
    visible: false
});


// --------------------------------------------------
// 5. County boundaries WMS layer
// --------------------------------------------------

const countyLayer = new ol.layer.Tile({
    source: new ol.source.TileWMS({
        url: WMS_URL,
        params: {
            LAYERS: COUNTIES,
            TILED: true
        },
        serverType: "geoserver",
        crossOrigin: "anonymous"
    }),
    visible: false
});


// --------------------------------------------------
// 6. Map view
// --------------------------------------------------

const view = new ol.View({
    center: ol.proj.fromLonLat([37.8, -1.2]),
    zoom: 6
});


// --------------------------------------------------
// 7. Facility classification
// --------------------------------------------------

function getProperty(properties, candidates) {

    for (const candidate of candidates) {

        const match = Object.keys(properties).find(
            key => key.toLowerCase() === candidate.toLowerCase()
        );

        if (
            match &&
            properties[match] !== null &&
            properties[match] !== undefined &&
            properties[match] !== ""
        ) {
            return properties[match];
        }
    }

    return "";
}


function classifyFacility(properties) {

    const name = String(getProperty(properties, [
        "name",
        "name_en",
        "name_sw",
        "name_latin"
    ])).toLowerCase();

    const amenity = String(getProperty(properties, [
        "amenity"
    ])).toLowerCase();

    const healthcare = String(getProperty(properties, [
        "healthcare",
        "healthca_1"
    ])).toLowerCase();

    const combined = `${name} ${amenity} ${healthcare}`;

    if (combined.includes("dispensary")) {
        return "Dispensary";
    }

    if (
        combined.includes("health centre") ||
        combined.includes("health center") ||
        combined.includes("healthcentre") ||
        combined.includes("healthcenter")
    ) {
        return "Health Centre";
    }

    if (combined.includes("hospital")) {
        return "Hospital";
    }

    if (
        combined.includes("clinic") ||
        amenity === "doctors" ||
        healthcare === "doctor"
    ) {
        return "Clinic";
    }

    if (
        healthcare === "general" ||
        healthcare === "counselling"
    ) {
        return "Health Centre";
    }

    return "Other";
}


// --------------------------------------------------
// 8. Facility marker colours
// --------------------------------------------------

const facilityColours = {

    "Hospital": "#D62828",

    "Health Centre": "#277DA1",

    "Dispensary": "#2A9D55",

    "Clinic": "#F4A261",

    "Other": "#8E44AD"

};


function facilityStyle(feature) {

    const properties = feature.getProperties();

    const type = classifyFacility(properties);

    return new ol.style.Style({

        image: new ol.style.Circle({

            radius: 8,

            fill: new ol.style.Fill({
                color: facilityColours[type]
            }),

            stroke: new ol.style.Stroke({
                color: "#FFFFFF",
                width: 2
            })

        })

    });
}


// --------------------------------------------------
// 9. Health facility vector layer
// --------------------------------------------------

const facilitySource = new ol.source.Vector();

const facilitiesLayer = new ol.layer.Vector({

    source: facilitySource,

    style: facilityStyle,

    visible: true

});


// --------------------------------------------------
// 10. Initialise map
// --------------------------------------------------

const map = new ol.Map({

    target: "map",

    layers: [
        osmLayer,
        countyLayer,
        underservedLayer,
        subcountyLayer,
        facilitiesLayer
    ],

    view: view,

    controls: [
        new ol.control.Zoom(),
        new ol.control.Rotate(),
        new ol.control.Attribution(),
        new ol.control.ScaleLine()
    ]

});


// --------------------------------------------------
// 11. Load facilities from GeoServer WFS
// --------------------------------------------------

const facilityStatus =
    document.getElementById("facility-status");

const wfsParameters = new URLSearchParams({

    service: "WFS",

    version: "1.1.0",

    request: "GetFeature",

    typeName: FACILITIES,

    outputFormat: "application/json",

    srsName: "EPSG:4326"

});

const facilityRequest =
    `${WFS_URL}?${wfsParameters.toString()}`;


fetch(facilityRequest)

    .then(response => {

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return response.json();

    })

    .then(data => {

        const features =
            new ol.format.GeoJSON().readFeatures(data, {

                dataProjection: "EPSG:4326",

                featureProjection: view.getProjection()

            });

        facilitySource.addFeatures(features);

        facilityStatus.textContent =
            `${features.length} health facilities loaded`;

        console.log(
            "Health facilities loaded:",
            features.length
        );

    })

    .catch(error => {

        console.error("Facility loading error:", error);

        facilityStatus.textContent =
            "Facility loading failed: " + error.message;

    });


// --------------------------------------------------
// 12. Layer visibility controls
// --------------------------------------------------

document.getElementById("subcountyToggle")
    .addEventListener("change", function() {

        subcountyLayer.setVisible(this.checked);

    });


document.getElementById("facilityToggle")
    .addEventListener("change", function() {

        facilitiesLayer.setVisible(this.checked);

    });


document.getElementById("underservedToggle")
    .addEventListener("change", function() {

        underservedLayer.setVisible(this.checked);

    });


document.getElementById("countyToggle")
    .addEventListener("change", function() {

        countyLayer.setVisible(this.checked);

    });


// --------------------------------------------------
// 13. County zoom buttons
// --------------------------------------------------

function zoomToCounty(extent4326) {

    const extent3857 = ol.proj.transformExtent(

        extent4326,

        "EPSG:4326",

        "EPSG:3857"

    );

    view.fit(extent3857, {

        padding: [60, 60, 60, 60],

        duration: 800,

        maxZoom: 12

    });

}


document.getElementById("mombasaBtn").addEventListener(
    "click",
    () => zoomToCounty([39.50, -4.20, 39.90, -3.80])
);


document.getElementById("kisiiBtn").addEventListener(
    "click",
    () => zoomToCounty([34.60, -1.00, 35.10, -0.50])
);


document.getElementById("isioloBtn").addEventListener(
    "click",
    () => zoomToCounty([37.70, 0.00, 39.20, 1.50])
);


// --------------------------------------------------
// 14. Popup configuration
// --------------------------------------------------

const popupElement =
    document.getElementById("popup");

const popupContent =
    document.getElementById("popup-content");

const popup = new ol.Overlay({

    element: popupElement,

    autoPan: {

        animation: {
            duration: 250
        }

    }

});

map.addOverlay(popup);


document.getElementById("popup-closer")
    .addEventListener("click", function() {

        popup.setPosition(undefined);

    });


// --------------------------------------------------
// 15. Safe popup display
// --------------------------------------------------

function escapeHTML(value) {

    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

}


function showFacilityPopup(feature, coordinate) {

    const properties = feature.getProperties();

    const name = getProperty(properties, [
        "name",
        "name_en",
        "name_sw",
        "name_latin"
    ]) || "Unnamed facility";

    const county = getProperty(properties, [
        "adm1_name"
    ]);

    const subcounty = getProperty(properties, [
        "adm2_name"
    ]);

    const operator = getProperty(properties, [
        "operator_t"
    ]);

    const type = classifyFacility(properties);

    popupContent.innerHTML = `

        <h3>Health Facility Information</h3>

        <b>Name:</b> ${escapeHTML(name)}<br>

        <b>Facility type:</b> ${escapeHTML(type)}<br>

        <b>County:</b> ${escapeHTML(county || "Not available")}<br>

        <b>Subcounty:</b> ${escapeHTML(subcounty || "Not available")}<br>

        <b>Operator:</b> ${escapeHTML(operator || "Not available")}

    `;

    popup.setPosition(coordinate);

}


// --------------------------------------------------
// 16. Subcounty GetFeatureInfo popup
// --------------------------------------------------

function showSubcountyPopup(coordinate) {

    const resolution = view.getResolution();

    const projection = view.getProjection();

    const url = subcountyLayer.getSource().getFeatureInfoUrl(

        coordinate,

        resolution,

        projection,

        {

            INFO_FORMAT: "application/json",

            FEATURE_COUNT: 10

        }

    );

    if (!url) {

        popupContent.textContent =
            "Could not create GetFeatureInfo request.";

        popup.setPosition(coordinate);

        return;

    }

    fetch(url)

        .then(response => {

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            return response.json();

        })

        .then(data => {

            if (!data.features || data.features.length === 0) {

                popupContent.textContent =
                    "No subcounty feature found at this location.";

                popup.setPosition(coordinate);

                return;

            }

            const properties =
                data.features[0].properties || {};

            const subcountyName = getProperty(properties, [

                "adm2_name",
                "adm2_name1",
                "subcounty",
                "sub_county",
                "name"

            ]);

            const facilityCount = getProperty(properties, [

                "facility_count",
                "fac_count",
                "join_count",
                "join_count_1",
                "count"

            ]);

            const percentage = getProperty(properties, [

                "pct_undrsv",
                "pct_underserved",
                "percentage_underserved",
                "pct_und"

            ]);

            popupContent.innerHTML = `

                <h3>Subcounty Access Information</h3>

                <b>Subcounty:</b>
                ${escapeHTML(subcountyName)}<br>

                <b>Health facility count:</b>
                ${escapeHTML(facilityCount)}<br>

                <b>Percentage underserved:</b>
                ${escapeHTML(percentage)}

            `;

            popup.setPosition(coordinate);

        })

        .catch(error => {

            console.error("GetFeatureInfo error:", error);

            popupContent.textContent =
                "GetFeatureInfo failed: " + error.message;

            popup.setPosition(coordinate);

        });

}


// --------------------------------------------------
// 17. Map click interaction
// --------------------------------------------------

map.on("singleclick", function(event) {

    popup.setPosition(undefined);

    // First check whether a health facility was clicked.

    const clickedFacility = map.forEachFeatureAtPixel(

        event.pixel,

        function(feature) {
            return feature;
        },

        {

            layerFilter: function(layer) {
                return layer === facilitiesLayer;
            }

        }

    );

    if (clickedFacility) {

        showFacilityPopup(clickedFacility, event.coordinate);

        return;

    }

    // If no facility was clicked, query the subcounty WMS layer.

    if (subcountyLayer.getVisible()) {

        showSubcountyPopup(event.coordinate);

    }

});
