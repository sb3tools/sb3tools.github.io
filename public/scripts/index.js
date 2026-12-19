const toolsSpan = document.querySelector("#tools > span");
const aiDetectorBtn = document.querySelector("#ai-detector-btn");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

const families = [
	"Hedvig Letters Serif",
	"DM Sans",
	"Playfair Display",
	"Instrument Sans",
	"PT Serif",
	"DM Serif Text",
];

// builds a CSS font shorthand string for a given family
const fontSpec = (family) => 'italic 100px "' + family + '"';

// make sure every font is actually loaded before measuring it
// one failing font won't block the others
Promise.allSettled(
	families.map((family) => document.fonts.load(fontSpec(family), "tools")),
).then((loaded) => {
	// use an offscreen canvas to measure text width
	const context = document.createElement("canvas").getContext("2d");
	if (!context) 
		return;

	// measure width of 'tools' for first font ONLY
	// every other font will be scaled so text won't jump around
	context.font = fontSpec(families[0]);
	const width = context.measureText("tools").width;
	const faces = families.flatMap((family, index) => {
		if (loaded[index].status !== "fulfilled" || !loaded[index].value.length)
			return []; // skip fonts that failed or returned no font faces

		context.font = fontSpec(family);
		return [{ family, scale: width / context.measureText("tools").width }];
	});
	if (faces.length < 2)
		return;

	let index = 0;
	setInterval(() => {
		if (motion.matches)
			return; // paused for reduced-motion users
		
		const { family, scale } = faces[index];
		toolsSpan.style.fontFamily = '"' + family + '"';
		toolsSpan.style.transform = "scaleX(" + scale + ")";
		index = (index + 1) % faces.length;
	}, 250);
});

const scratch = document.querySelector("#scratch");
const scratchShape = scratch.querySelector(".scratch-shape");
const hatMorph = scratchShape.querySelector('[data-morph="hat"]');
const stackMorph = scratchShape.querySelector('[data-morph="stack"]');
const variants = ["stack", "hat", "motion", "event", "sound"];
let variant = 0;
let previousVariant = "stack";
setInterval(() => {
	if (motion.matches)
		return;

	const nextVariant = variants[++variant % variants.length];
	if (nextVariant === "hat")
		hatMorph.beginElement();
	else if (previousVariant === "hat")
		stackMorph.beginElement();
	
	scratch.dataset.block = nextVariant;
	previousVariant = nextVariant;
}, 4300);

const svgNode = (tag, attributes = {}) => {
	const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
	for (const [name, value] of Object.entries(attributes))
		node.setAttribute(name, value);
	return node;
};

async function animateBackground() {
	const image = document.querySelector(".bg-art img");
	const response = await fetch(image.src);
	if (!response.ok) return;
	const source = new DOMParser().parseFromString(
		await response.text(),
		"image/svg+xml",
	);
	if (source.documentElement.localName !== "svg") return;
	const art = document.importNode(source.documentElement, true);
	const layer = art.querySelector("g[mask]");
	if (!layer?.children.length) return;
	art.setAttribute("aria-hidden", "true");
	art.setAttribute("focusable", "false");
	image.after(art);
	const { width, height } = art.viewBox.baseVal;
	const centerX = width / 2;
	const centerY = height / 2;
	const rings = svgNode("pattern", {
		id: "block-rings",
		width,
		height,
		patternUnits: "userSpaceOnUse",
	});
	const ringColor = svgNode("radialGradient", {
		id: "block-ring-color",
		gradientUnits: "userSpaceOnUse",
		cx: centerX,
		cy: centerY,
		r: Math.hypot(centerX, centerY),
	});
	for (const [offset, color] of [
		["0%", "#ff9a45"],
		["45%", "#ff7545"],
		["100%", "#ff474e"],
	]) {
		ringColor.append(svgNode("stop", { offset, "stop-color": color }));
	}
	const ringLines = svgNode("g", {
		fill: "none",
		stroke: "url(#block-ring-color)",
		"stroke-opacity": 0.65,
		"stroke-width": 1.8,
		style: "filter: drop-shadow(0 0 1.7px #ff482e85)",
	});
	for (let radius = 45; radius <= 1000; radius += 25) {
		ringLines.append(
			svgNode("circle", { cx: centerX, cy: centerY, r: radius }),
		);
	}
	rings.append(ringLines);
	const clip = svgNode("clipPath", { id: "orbit-ring-clip" });
	const blocks = [...layer.children].map((path) => {
		const { x, y, width, height } = path.getBBox();
		const silhouette = path.cloneNode();
		clip.append(silhouette);
		path.classList.add("orbit-block");
		return {
			path,
			silhouette,
			width,
			height,
			x: x + width / 2,
			y: y + height / 2,
		};
	});
	art.querySelector("defs").append(ringColor, rings, clip);
	layer.after(
		svgNode("rect", {
			width,
			height,
			fill: "url(#block-rings)",
			"clip-path": "url(#orbit-ring-clip)",
			mask: layer.getAttribute("mask"),
		}),
	);
	image.hidden = true;

	const radiusX =
		centerX - Math.max(...blocks.map((block) => block.width)) / 2 - 18;
	const radiusY =
		centerY - Math.max(...blocks.map((block) => block.height)) / 2 - 18;
	const angleOf = ({ x, y }) =>
		Math.atan2((y - centerY) / radiusY, (x - centerX) / radiusX);
	blocks.sort((a, b) => angleOf(a) - angleOf(b));
	const step = (2 * Math.PI) / blocks.length;
	const start = -Math.PI + step / 2;
	function placeBlocks(phase) {
		for (const [index, { path, silhouette, x, y }] of blocks.entries()) {
			const angle = start + phase + index * step;
			const dx = centerX + radiusX * Math.cos(angle) - x;
			const dy = centerY + radiusY * Math.sin(angle) - y;
			const position = `translate(${dx} ${dy})`;
			path.setAttribute("transform", position);
			silhouette.setAttribute("transform", position);
		}
	}

	let phase = 0;
	let previous;
	function orbit(now) {
		if (previous !== undefined && !motion.matches) {
			phase -= (Math.min(now - previous, 64) * 2 * Math.PI) / 44000;
			placeBlocks(phase);
		}
		previous = now;
		requestAnimationFrame(orbit);
	}
	placeBlocks(phase);
	requestAnimationFrame(orbit);
}

animateBackground().catch(() => {});

aiDetectorBtn.addEventListener("click", () => {
	window.location.href = "tools/ai-detector.html";
});
