const bgArt = document.querySelector(".bg-art");

function translateBg(event) {
    const mouseX = event.pageX;
    const mouseY = event.pageY;
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;

    const maxX = 6;
    const maxY = 4.5;

    // normalize coordinates to ±1 range
    const xNorm = (mouseX / viewWidth) * 2 - 1;
    const yNorm = (mouseY / viewHeight) * 2 - 1;

    const x = xNorm * maxX;
    const y = yNorm * maxY;

    bgArt.style.transform = `translate(${x}px, ${y}px)`;
}

window.addEventListener("mousemove", translateBg);
window.addEventListener("resize", translateBg);
window.addEventListener("DOMContentLoaded", translateBg);
