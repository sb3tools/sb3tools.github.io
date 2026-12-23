const API_URL = "https://scratch-ai-detector.vercel.app/";

const uploadBtn = document.querySelector("#project-upload");
const loadBtn = document.querySelector("#project-load");
const linkInput = document.querySelector("#project-link");
const output = document.querySelector("#score-result");
const progress = document.querySelector("#processing-progress");
const main = document.querySelector("main");

const verdict = document.querySelector("#verdict");
const confidence = document.querySelector("#confidence");

const title = document.querySelector("#results-header");
const verdictRow = document.querySelector("#result-verdict");
const confidenceRow = document.querySelector("#result-confidence");

const projectLinksHeader = document.querySelector("#project-links-header");
const scratchLinkButton = document.querySelector(".scratch-link");
const scratchLink = scratchLinkButton.querySelector("a");
const turbowarpLinkButton = document.querySelector(".turbowarp-link");
const turbowarpLink = turbowarpLinkButton.querySelector("a");
const noProjectLink = document.querySelector("#no-project-link");
const verdictColors = {
	"Likely human": "#198340",
	Inconclusive: "#777d86",
	Suspicious: "#c8870c",
	"Likely AI-generated": "#d83832",
};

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
	resetProjectLinks();
	title.textContent = "Results";
	title.hidden = verdictRow.hidden = confidenceRow.hidden = true;
}

function outputResults(result, uploadTitle) {
	if (!Object.hasOwn(verdictColors, result.band) ||
		!["low", "medium", "high"].includes(result.confidence)) {
		throw new Error("The detector returned an invalid result.");
	}

	const projectTitle = [result.project_title, uploadTitle].find(
		(name) => typeof name === "string" && name.trim(),
	);
	if (projectTitle) title.textContent = "Results (" + projectTitle.trim() + "):";
	verdict.textContent = result.band.charAt(0).toLowerCase() + result.band.slice(1);
	verdict.style.setProperty("--verdict-col", verdictColors[result.band]);
	const level = result.confidence;
	confidence.textContent = level.charAt(0).toUpperCase() + level.slice(1);
	title.hidden = verdictRow.hidden = confidenceRow.hidden = false;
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
		if (response.status === 413) throw new Error("This upload is too large.");
		if (response.status === 429) throw new Error("Too many requests. Try again shortly.");
		throw new Error("Could not analyze this project.");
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
			if (data.stage === "downloading") {
				setProgress(15);
				output.textContent = "Downloading project...";
			} else if (data.stage === "analyzing") {
				setProgress(55);
				output.textContent = "Analyzing project...";
			}
		} else if (event === "result")
			completeResult(data.result);
		else if (event === "error")
			throw new Error(
				"Could not analyze this project.",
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

	const assets = {};
	const assetFiles = Object.values(zip.files).filter(
		(entry) => !entry.dir && entry.name !== "project.json",
	);
	for (const [index, entry] of assetFiles.entries()) {
		assets[entry.name] = await entry.async("base64");
		setProgress(15 + Math.round((15 * (index + 1)) / assetFiles.length));
	}
	if (assetFiles.length === 0) setProgress(30);

	return { project, assets };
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

	output.textContent = "Loading project...";
	resetResults();

	try {
		const project_id = getScratchProjectId(linkInput.value);
		const searchParams = new URLSearchParams(window.location.search);
		if (!searchParams.has("id") || searchParams.get('id') !== project_id) {
			searchParams.set("id", project_id);
			history.replaceState(null, "", "?" + searchParams);
		}

		setProgress(30);
		progress.scrollIntoView({ behavior: "smooth" });
		output.textContent = "Scoring project...";
		await scoreProject({ project_id });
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
