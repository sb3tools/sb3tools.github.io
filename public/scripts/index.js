const toolsSpan = document.querySelector("#tools");
const aiDetectorBtn = document.querySelector("#ai-detector-btn");
const canvas = document.getElementById("shader");
const source = document.getElementById("bg");

// cycle font families for `tools`
const FAMILIES = ["DM Sans", "Hedvig Letters Serif", "Playfair Display"];

let fontIdx = 0;
setInterval(() => {
    toolsSpan.style.fontFamily = FAMILIES[fontIdx];
    fontIdx = (fontIdx + 1) % FAMILIES.length;
}, 300);

aiDetectorBtn.addEventListener("click", () => {
    window.location.href = "tools/ai-detector.html";
});

// radial outlines via webgl
const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: false,
    antialias: true,
});

if (!gl) {
    throw new Error("WebGL 2 is not supported");
}

const SETTINGS = {
    threshold: 0.51,
    count: 46,
    thickness: 2,
    spacing: 25,
    softness: 0.73,
    offset: 20,
    phase: 1.0,
    smoothing: 0.0,
    fade: 1.0, // 1 = rings fade out with the artwork, 0 = no fade

    colorStart: [1.0, 0.65, 0.2],
    colorEnd: [1.0, 0.35, 0.4],
};

const vertexSource = `#version 300 es
in vec2 a_position;
out vec2 v_uv;

void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 out_color;

uniform sampler2D u_source;
uniform vec2 u_resolution;
uniform vec2 u_center;
uniform vec2 u_artHalf;
uniform float u_fade;
uniform int u_count;
uniform float u_threshold;
uniform float u_thickness;
uniform float u_spacing;
uniform float u_softness;
uniform float u_offset;
uniform float u_phase;
uniform float u_smoothing;
uniform vec3 u_colorStart;
uniform vec3 u_colorEnd;

// probably not the most efficient implementation here but oh well
void main() {
    vec2 pixel = v_uv * u_resolution;

    // scale y so that the background's aspect ratio becomes 1:1, measure circles there, and map back
    // -> turns the concentric circles into concentric ellipses
    //    with the same proportions as the image
    vec2 offsetFromCenter = pixel - u_center;
    offsetFromCenter.y *= u_artHalf.x / u_artHalf.y;
    float distanceFromCenter = length(offsetFromCenter);

    float phaseOffset = u_phase * u_spacing;
    float halfThickness = u_thickness * 0.5;

    // built-in antialiasing & feathering kernel
    float edgeSoftness = max(0.15, u_softness * halfThickness);
    edgeSoftness += u_smoothing * u_spacing;

    // compute nearest ring
    float base = u_offset + phaseOffset;
    float lastIndex = float(max(u_count - 1, 0));
    float nearestIdx = clamp(
        round((distanceFromCenter - base) / u_spacing),
        0.0,
        lastIndex
    );
    float ringDistance = abs(distanceFromCenter - (base + nearestIdx * u_spacing));
    float ringAlpha = (u_count > 0)
        ? 1.0 - smoothstep(
            halfThickness - edgeSoftness,
            halfThickness + edgeSoftness,
            ringDistance
        )
        : 0.0;

    float sourceAlpha = texture(u_source, v_uv).a;
    float blockMask = smoothstep(
        u_threshold,
        min(1.0, u_threshold + 0.08),
        sourceAlpha
    );

    float gradient = smoothstep(
        0.0,
        length(u_resolution) * 0.5,
        distanceFromCenter
    );
    vec3 color = mix(u_colorStart, u_colorEnd, gradient);

    // same radial fade as the background's alpha mask
    vec2 q = (pixel - u_center) / u_artHalf;
    float fade = mix(1.0, clamp(1.0 - length(q), 0.0, 1.0), u_fade);

    out_color = vec4(color, ringAlpha * blockMask * fade);
}`;

function createShader(type, sourceCode) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, sourceCode);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`Shader compilation failed: ${message}`);
    }

    return shader;
}

function createProgram() {
    const vertexShader = createShader(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(`Shader linking failed: ${message}`);
    }

    return program;
}

const program = createProgram();
const positionLocation = gl.getAttribLocation(program, "a_position");
const sourceLocation = gl.getUniformLocation(program, "u_source");
const resolutionLocation = gl.getUniformLocation(program, "u_resolution");
const centerLocation = gl.getUniformLocation(program, "u_center");
const artHalfLocation = gl.getUniformLocation(program, "u_artHalf");
const fadeLocation = gl.getUniformLocation(program, "u_fade");
const countLocation = gl.getUniformLocation(program, "u_count");
const thresholdLocation = gl.getUniformLocation(program, "u_threshold");
const thicknessLocation = gl.getUniformLocation(program, "u_thickness");
const spacingLocation = gl.getUniformLocation(program, "u_spacing");
const softnessLocation = gl.getUniformLocation(program, "u_softness");
const offsetLocation = gl.getUniformLocation(program, "u_offset");
const phaseLocation = gl.getUniformLocation(program, "u_phase");
const smoothingLocation = gl.getUniformLocation(program, "u_smoothing");
const colorStartLocation = gl.getUniformLocation(program, "u_colorStart");
const colorEndLocation = gl.getUniformLocation(program, "u_colorEnd");

const positionBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
);

const sourceTexture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

gl.useProgram(program);
gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
gl.enableVertexAttribArray(positionLocation);
gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
gl.uniform1i(sourceLocation, 0);

let sourceReady = false;

// the svg is rasterized into a 2D canvas at the exact display size
// -> texture, rings, and canvas always align
const raster = document.createElement("canvas");
const rasterCtx = raster.getContext("2d");
const artRect = { x: 0, y: 0, w: 1, h: 1 };

// shader should see the blocks at full alpha, so load a copy of the svg with the mask removed.
let shaderImage = null;

async function loadUnmaskedSource() {
    try {
        const response = await fetch(source.currentSrc || source.src);
        const text = await response.text();
        const unmasked = text.replace(/\smask="[^"]*"/g, ""); // remove mask
        const url = URL.createObjectURL(
            new Blob([unmasked], { type: "image/svg+xml" }),
        );
        const img = new Image();
        img.onload = () => {
            shaderImage = img;
            URL.revokeObjectURL(url);
            resize();
        };
        img.src = url;
    } catch (error) {
        // fall back to the masked image
        console.warn("Could not load unmasked background", error);
    }
}

function uploadSource() {
    if (!source.naturalWidth || !source.naturalHeight) {
        return;
    }

    const width = canvas.width;
    const height = canvas.height;
    if (!width || !height) {
        return;
    }

    raster.width = width;
    raster.height = height;
    rasterCtx.clearRect(0, 0, width, height);

    const naturalWidth = source.naturalWidth;
    const naturalHeight = source.naturalHeight;
    const fit = getComputedStyle(source).objectFit;
    let scale;
    if (fit === "contain")
        scale = Math.min(width / naturalWidth, height / naturalHeight);
    else if (fit === "none")
        scale = canvas.width / canvas.clientWidth;
    else if (fit === "cover")
        scale = Math.max(width / naturalWidth, height / naturalHeight);
    else
        scale = null; // fill: stretch

    artRect.w = scale ? naturalWidth * scale : width;
    artRect.h = scale ? naturalHeight * scale : height;
    artRect.x = (width - artRect.w) / 2;
    artRect.y = (height - artRect.h) / 2;
    rasterCtx.drawImage(
        shaderImage || source,
        artRect.x,
        artRect.y,
        artRect.w,
        artRect.h,
    );

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raster);
    sourceReady = true;
}

function resize() {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
    const height = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));

    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    uploadSource();
    render();
}

function render() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!sourceReady) {
        return;
    }

    const unit = artRect.w / source.naturalWidth;
    const cx = artRect.x + artRect.w / 2;
    const cy = canvas.height - (artRect.y + artRect.h / 2);

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTexture);
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform2f(centerLocation, cx, cy);
    gl.uniform2f(artHalfLocation, artRect.w / 2, artRect.h / 2);
    gl.uniform1f(fadeLocation, SETTINGS.fade);
    gl.uniform1i(countLocation, SETTINGS.count);
    gl.uniform1f(thresholdLocation, SETTINGS.threshold);
    gl.uniform1f(thicknessLocation, SETTINGS.thickness * unit);
    gl.uniform1f(spacingLocation, SETTINGS.spacing * unit);
    gl.uniform1f(softnessLocation, SETTINGS.softness);
    gl.uniform1f(offsetLocation, SETTINGS.offset * unit);
    gl.uniform1f(phaseLocation, SETTINGS.phase);
    gl.uniform1f(smoothingLocation, SETTINGS.smoothing);
    gl.uniform3fv(colorStartLocation, SETTINGS.colorStart);
    gl.uniform3fv(colorEndLocation, SETTINGS.colorEnd);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
}

source.addEventListener("load", () => {
    loadUnmaskedSource();
    resize();
});
window.addEventListener("resize", resize);

resize();
if (source.complete && source.naturalWidth) {
    loadUnmaskedSource();
}
