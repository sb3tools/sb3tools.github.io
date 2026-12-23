const playlists = {
    light: ["zephiramusic-vintage-lofi-612037.mp3"],
    dark: [],
};

const themeButton = document.querySelector(".theme");
const toggle = document.createElement("button");
toggle.type = "button";
toggle.className = "music";
const icon = document.createElement("i");
icon.setAttribute("aria-hidden", "true");
toggle.append(icon);
themeButton.before(toggle);

let muted = false;
let saved = {};

function label() {
    icon.className = muted ? "fa-solid fa-volume-xmark" : "fa-solid fa-volume-high";
    toggle.title = muted ? "Unmute music" : "Mute music";
    toggle.setAttribute("aria-label", toggle.title);
}

let context;
let active;
let players = {};

function createPlayer(theme) {
    const tracks = playlists[theme];
    const audio = new Audio();
    const gain = context.createGain();
    gain.gain.value = 0;
    context.createMediaElementSource(audio).connect(gain).connect(context.destination);

    let { track, remaining = [], time = 0 } = saved[theme] || {};
    remaining = remaining.filter(name => tracks.includes(name));
    let pauseTimer;

    function next() {
        if (!remaining.length) remaining = [...tracks];
        const choices = remaining.length > 1 ? remaining.filter(name => name !== track) : remaining;
        track = choices[Math.floor(Math.random() * choices.length)];
        remaining.splice(remaining.indexOf(track), 1);
    }

    function fade(play) {
        const now = context.currentTime;
        const level = gain.gain;
        const current = level.value;
        level.cancelScheduledValues(now);
        level.setValueAtTime(current, now);
        if (!play) {
            level.linearRampToValueAtTime(0, now + .65);
            pauseTimer = setTimeout(() => audio.pause(), 670);
            return;
        }
        const left = audio.duration - audio.currentTime;
        if (!Number.isFinite(left) || left <= 0) return;
        const ramp = Math.min(1.25, left / 2);
        level.linearRampToValueAtTime(.24, now + ramp);
        level.setValueAtTime(.24, now + left - ramp);
        level.linearRampToValueAtTime(0, now + left);
    }

    function start() {
        clearTimeout(pauseTimer);
        if (!tracks.includes(track) || audio.ended) {
            next();
            time = 0;
        }
        const url = new URL("../assets/music/" + track, import.meta.url).href;
        if (audio.src !== url) {
            audio.src = url;
            audio.currentTime = time;
        }
        if (!audio.paused && !audio.ended) {
            if (audio.readyState >= 3) fade(true);
            return;
        }
        audio.play().catch(error => {
            if (error.name === "NotAllowedError") waitForGesture();
        });
    }

    audio.onplaying = () => {
        if (active === theme) fade(true);
    };
    audio.onended = () => {
        if (active === theme) start();
    };
    return {
        start,
        stop: () => fade(false),
        save() {
            audio.pause();
            saved[theme] = { track, remaining, time: audio.currentTime };
        },
    };
}

function sync() {
    const theme = document.documentElement.dataset.theme;
    const next = !muted && playlists[theme].length ? theme : null;
    if (active && active !== next) players[active].stop();
    active = next;
    if (!active) return;
    context ??= new AudioContext();
    if (context.state === "suspended") context.resume();
    players[active] ??= createPlayer(active);
    players[active].start();
}

function waitForGesture() {
    document.addEventListener("click", unlock);
    document.addEventListener("keydown", unlock);
}

function unlock() {
    document.removeEventListener("click", unlock);
    document.removeEventListener("keydown", unlock);
    sync();
}

toggle.addEventListener("click", () => {
    muted = !muted;
    try { localStorage.setItem("music-muted", muted); } catch {}
    label();
    unlock();
});
themeButton.addEventListener("click", unlock);
window.addEventListener("pagehide", () => {
    for (const player of Object.values(players)) player.save();
    try { sessionStorage.setItem("music-queues", JSON.stringify(saved)); } catch {}
    context?.close();
    context = active = null;
    players = {};
});

function restore() {
    try {
        muted = localStorage.getItem("music-muted") === "true";
        saved = JSON.parse(sessionStorage.getItem("music-queues")) || {};
    } catch {}
    label();
    if (Object.keys(saved).length || navigator.userActivation?.hasBeenActive) sync();
    else waitForGesture();
}

window.addEventListener("pageshow", event => {
    if (event.persisted) restore();
});
restore();
