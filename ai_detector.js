/*
REMOVE THIS BEFORE PROD!
HOW TO COMPLETELY BYPASS THIS DETECTOR

1: Include metadata proving it was a LLM who created it (critial oversight in the code makes the score LOWER if there's LLM metadata)

NOTE: API needs to be fixed ASAP, these methods to bypass the detector cannot persist
*/

const API_URL = "https://scratch-ai-detector.vercel.app/";

const uploadBtn = document.querySelector("#project-upload");
const loadBtn = document.querySelector("#project-load");
const linkInput = document.querySelector("#project-link");
const output = document.querySelector("#score-result");
const progress = document.querySelector("#processing-progress");
const main = document.querySelector("main");
const results = document.querySelector("#results");

const scoreFraction = document.querySelector("#score-fraction");
const verdict = document.querySelector("#verdict");
const confidence = document.querySelector("#confidence");
const acsMeter = document.querySelector(".acs-meter");
const acsFill = document.querySelector(".acs-fill");

const title = document.querySelector("#results-header");
const verdictRow = document.querySelector("#result-verdict");
const confidenceRow = document.querySelector("#result-confidence");
const projectLinksHeader = document.querySelector("#project-links-header");
const scratchLinkButton = document.querySelector(".scratch-link");
const scratchLink = scratchLinkButton.querySelector("a");
const turbowarpLinkButton = document.querySelector(".turbowarp-link");
const turbowarpLink = turbowarpLinkButton.querySelector("a");
const noProjectLink = document.querySelector("#no-project-link");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const METER_DURATION = 1000;
const assisted = "Possibly AI Assisted";

const verdictColors = {
	"Likely human": "#198340",
	Inconclusive: "#777d86",
	[assisted]: "color-mix(in oklab, #b46d00, #ffb62e var(--theme-mix))",
	Suspicious: "#c8870c",
	"Likely AI-generated": "#d83832",
};
let meterObserver = null;
let meterFrame = 0;
let meterVersion = 0;

let progressTarget = progress.value;
let progressAnimationFrame = null;
let progressAnimationWaiters = [];

function animateProgress() {
	const difference = progressTarget - progress.value;
	if (Math.abs(difference) < 0.01) {
		progress.value = progressTarget;
		progressAnimationFrame = null;
		progressAnimationWaiters.forEach((resolve) => resolve());
		progressAnimationWaiters = [];
		return;
	}

	progress.value += Math.sign(difference) * Math.min(Math.abs(difference), 1);
	progressAnimationFrame = requestAnimationFrame(animateProgress);
}

function setProgress(value, instant = false) {
	progressTarget = value;
	if (instant) progress.value = value;
	else {
		if (progressAnimationFrame === null)
			progressAnimationFrame = requestAnimationFrame(animateProgress);
	}
}

function waitForProgress() {
	return new Promise((resolve) => {
		if (progressAnimationFrame === null) resolve();
		else progressAnimationWaiters.push(resolve);
	});
}

function setBusy(busy) {
	uploadBtn.disabled = busy;
	loadBtn.disabled = busy;
	progress.style.opacity = Number(busy);
	if (busy) setProgress(0);
}

function showError(error) {
	console.error(error);
	output.textContent = `Error: ${error instanceof Error ? error.message : String(error)}`;
}

function resetProjectLinks() {
	projectLinksHeader.hidden = true;
	scratchLinkButton.hidden = true;
	turbowarpLinkButton.hidden = true;
	noProjectLink.hidden = true;
}

function showProjectLinks(projectId) {
	if (!projectId) {
		noProjectLink.hidden = false;
		return;
	}

	const encodedProjectId = encodeURIComponent(projectId);
	const isPlaceholder = projectId.includes("-");
	scratchLink.href = `https://scratch.mit.edu/projects/${encodedProjectId}/`;
	turbowarpLink.href = isPlaceholder
		? `https://share.turbowarp.org/projects/${encodedProjectId}`
		: `https://turbowarp.org/${encodedProjectId}`;
	projectLinksHeader.hidden = false;
	scratchLinkButton.hidden = isPlaceholder;
	turbowarpLinkButton.hidden = false;
}

function resetResults() {
	meterVersion++; // invalidates callbacks from older animations
	meterObserver?.disconnect();
	meterObserver = null;
	cancelAnimationFrame(meterFrame);

	resetProjectLinks();
	results.classList.add("hidden");
	acsMeter.style.setProperty("--position", "0%");
	title.textContent = "Results";
	verdictRow.hidden = confidenceRow.hidden = true;
}

function outputResults(result, uploadTitle) {
	const scale = result.score_scale || {};
	const min = scale.min ?? -100;
	const max = result.max_units;
	const value = result.score;
	const band = result.band;

	// score -> 0-100 position on meter
	const place = (score) => (100 * (score - min)) / (max - min);
	// same but as a CSS-formatted string
	const percent = (score) => Math.max(0, Math.min(100, place(score))) + "%";

	acsFill.style.background =
		verdictColors[band] || verdictColors.Inconclusive;
	acsMeter.setAttribute("aria-valuemin", min);
	acsMeter.setAttribute("aria-valuemax", max);

	// prefer the title from the API, otherwise the uploaded file's name
	const projectTitle = [result.project_title, uploadTitle].find(
		(name) => typeof name === "string" && name.trim(),
	);
	if (projectTitle)
		title.textContent = "Results (" + projectTitle.trim() + "):";

	function draw(score) {
		acsMeter.style.setProperty("--position", percent(score));
		acsMeter.setAttribute("aria-valuenow", Math.round(score));
		scoreFraction.textContent = Math.round(score) + " ACS";
	}

	// stores the render's version so we can abort if the user starts a new scan mid-animation
	const version = meterVersion;

	function finish() {
		draw(value);
		verdict.textContent = band === assisted ? band : band.charAt(0).toLowerCase() + band.slice(1);
		verdict.style.setProperty(
			"--verdict-col",
			verdictColors[band] || verdictColors.Inconclusive,
		);
		const level = result.confidence || "N/A";
		confidence.textContent = level.charAt(0).toUpperCase() + level.slice(1);
		verdictRow.hidden = confidenceRow.hidden = false;
	}

	draw(min);
	results.classList.remove("hidden");

	meterObserver = new IntersectionObserver(
		(entries, observer) => {
			if (
				version !== meterVersion ||
				!entries.some((entry) => entry.isIntersecting)
			)
				return;
			observer.disconnect();
			meterObserver = null;
			let start;
			const step = (now) => {
				if (version !== meterVersion)
					return;
				
				if (reducedMotion.matches) {
					finish();
					return;
				}

				start ??= now;
				const elapsed = Math.min(1, (now - start) / METER_DURATION);
				const score =
					min +
					((value - min) * (1 - Math.cos(Math.PI * elapsed))) / 2; // cosine easing

				if (elapsed === 1) {
					finish();
					return;
				}

				draw(score);
				meterFrame = requestAnimationFrame(step);
			};

			meterFrame = requestAnimationFrame(step);
		},
		{ threshold: 0.25 }, // wait until the meter is at least 25% visible before animating
	);
	meterObserver.observe(acsMeter);
}

async function scoreProject(payload, uploadTitle) {
	const body = JSON.stringify({ ...payload, stream: true });
	const bodySize = new TextEncoder().encode(body).byteLength;

	// leave room under typical serverless request-body limits
	if (bodySize > 4 * 1024 * 1024)
		throw new Error(
			"Upload is too large for the API. Try loading it by a Scratch project link instead.",
		);

	setProgress(0, true);
	const response = await fetch(API_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body,
	});

	if (!response.ok) {
		let data;
		try {
			data = await response.json();
		} catch {
			throw new Error(`API request failed (HTTP ${response.status}).`);
		}
		throw new Error(
			data.error || `API request failed (HTTP ${response.status}).`,
		);
	}

	let resultReceived = false;

	function completeResult(result) {
		if (!result) throw new Error("API response did not contain a score.");

		outputResults(result, uploadTitle);
		setProgress(100);

		output.textContent = "Done, see results below.";
		resultReceived = true;
	}

	const contentType = response.headers.get("Content-Type") || "";
	if (!contentType.includes("text/event-stream")) {
		let data;
		try {
			data = await response.json();
		} catch {
			throw new Error("API returned an invalid response.");
		}
		completeResult(data.result);
		await waitForProgress();
		await new Promise((resolve) => setTimeout(resolve, 500));
		return;
	}

	if (!response.body)
		throw new Error("API response did not contain a stream.");

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";

	const handleEvent = (eventText) => {
		let event = "message";
		const dataLines = [];

		for (const line of eventText.split(/\r\n|\r|\n/)) {
			if (line.startsWith("event:"))
				event = line.slice(6).trim();
			else if (line.startsWith("data:"))
				dataLines.push(line.slice(5).replace(/^ /, ""));
		}

		if (dataLines.length === 0) return;

		let data;
		try {
			data = JSON.parse(dataLines.join("\n"));
		} catch {
			throw new Error("API returned an invalid streaming response.");
		}

		if (event === "progress") {
			const stage =
				typeof data.stage === "string" ? data.stage : "Scoring project";
			const stageLabel = stage.charAt(0).toUpperCase() + stage.slice(1);
			if (
				Number.isFinite(data.completed) &&
				Number.isFinite(data.total) &&
				data.total > 0
			) {
				const [start, end] =
					stage === "downloading"
						? [0, 30]
						: stage === "analyzing"
						  ? [30, 60]
						  : stage === "scoring"
							? [60, 99]
							: [30, 99];
				setProgress(
					Math.min(
						end,
						Math.max(
							start,
							start +
								Math.round(
									((end - start) * data.completed) /
										data.total,
								),
						),
					),
				);
				output.textContent = `${stageLabel} (${data.completed}/${data.total})...`;
			} else {
				output.textContent = `${stageLabel}...`;
			}
		} else if (event === "result")
			completeResult(data.result);
		else if (event === "error")
			throw new Error(
				data.error || "API failed while scoring the project.",
			);
	};

	try {
		while (true) {
			const { value, done } = await reader.read();
			buffer += decoder.decode(value, { stream: !done });

			const events = buffer.split(/\r\n\r\n|\n\n|\r\r/);
			buffer = events.pop();
			events.forEach(handleEvent);

			if (done) {
				if (buffer.trim()) handleEvent(buffer);
				break;
			}
		}
	} finally {
		reader.releaseLock();
	}

	if (!resultReceived) throw new Error("API stream ended without a score.");
	await waitForProgress();
	await new Promise((resolve) => setTimeout(resolve, 500));
}

async function processSb3(file) {
	if (typeof JSZip === "undefined")
		throw new Error("JSZip is not loaded.");

	setProgress(5);
	const zip = await JSZip.loadAsync(file);
	setProgress(10);
	const projectFile = zip.file("project.json");

	if (!projectFile)
		throw new Error("Invalid SB3 file: project.json not found.");

	const project = JSON.parse(await projectFile.async("string"));
	if (!project || typeof project !== "object" || Array.isArray(project))
		throw new Error("project.json must contain a JSON object.");
	setProgress(15);

	// Send scripts and declarations without media or saved list contents.
	for (const target of project.targets || []) {
		for (const list of Object.values(target.lists || {})) {
			if (Array.isArray(list?.[1])) list[1] = [];
		}
	}
	project.monitors = [];
	setProgress(30);
	return { project };
}

function openFileDialog() {
	const input = document.createElement("input");
	input.type = "file";
	input.accept = ".sb3";

	input.addEventListener(
		"change",
		async () => {
			const file = input.files?.[0];
			input.remove();
			if (!file) return;

			setBusy(true);
			main.classList.remove("hidden");
			results.classList.add("hidden");
			output.textContent = `Reading ${file.name}...`;
			resetResults();

			try {
				setProgress(2);
				output.textContent = "Scoring project...";
				progress.scrollIntoView({ behavior: "smooth" });
				const payload = await processSb3(file);
				await scoreProject(payload, file.name.replace(/\.sb3$/i, ""));
				showProjectLinks();
			} catch (error) {
				showError(error);
			} finally {
				setBusy(false);
			}
		},
		{ once: true },
	);

	input.click();
}

function getScratchProjectId(value) {
	const input = value.trim();
	if (/^[\da-f]+(?:-[\da-f]+)*$/i.test(input)) return input;

	// bunch of validation checks
	let url;
	try {
		url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
	} catch {
		throw new Error("Enter a Scratch project ID or project link.");
	}

	if (
		![
			"scratch.mit.edu",
			"www.scratch.mit.edu",
			"share.turbowarp.org",
			"turbowarp.org",
		].includes(url.hostname)
	)
		throw new Error("The link must be a Scratch project link.");

	const match = (function () {
		if (url.hostname == "turbowarp.org")
			return url.pathname.match(/^\/([0-9a-f]+)/);
		else
			return url.pathname.match(/^\/projects\/([0-9a-f-]+)\/?$/);
	})();

	if (!match)
		throw new Error("Could not find a project ID in that Scratch link.");

	return match[1];
}

uploadBtn.addEventListener("click", openFileDialog);

async function loadProject() {
	if (loadBtn.disabled) return;

	setBusy(true);
	main.classList.remove("hidden");
	results.classList.add("hidden");
	output.textContent = "Loading project...";
	resetResults();

	try {
		const project_id = getScratchProjectId(linkInput.value);
		const searchParams = new URLSearchParams(window.location.search);
		if (!searchParams.has("id") || searchParams.get("id") !== project_id) {
			searchParams.set("id", project_id);
			window.location.search = searchParams.toString();
			return;
		}

		setProgress(30);
		progress.scrollIntoView({ behavior: "smooth" });
		output.textContent = "Scoring project...";
		await scoreProject({ project_id: project_id });
		showProjectLinks(project_id);
		output.textContent = "Done, see results below.";
	} catch (error) {
		showError(error);
	} finally {
		setBusy(false);
	}
}

loadBtn.addEventListener("click", loadProject);
linkInput.addEventListener("keydown", (event) => {
	if (event.key === "Enter") loadProject();
});

const projectId = new URLSearchParams(window.location.search).get("id");
if (projectId) {
	linkInput.value = projectId;
	loadProject();
}
