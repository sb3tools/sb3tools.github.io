const toolsSpan = document.querySelector("#tools");
const aiDetectorBtn = document.querySelector("#ai-detector-btn");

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