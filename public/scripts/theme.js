(() => {
    const root = document.documentElement;
    let theme = "light";
    try {
        if (localStorage.getItem("theme") === "dark") theme = "dark";
    } catch {}
    root.dataset.theme = theme;
    root.style.colorScheme = theme;

    document.addEventListener(
        "DOMContentLoaded",
        () => {
            const button = document.querySelector(".theme");
            if (!button) return;
            import("./music.js");
            import("./navigation.js");

            button.replaceChildren(
                ...["sun", "moon"].map((name) => {
                    const icon = document.createElement("i");
                    icon.className = "fa-solid fa-" + name;
                    icon.setAttribute("aria-hidden", "true");
                    return icon;
                }),
            );
            const label = () =>
                button.setAttribute(
                    "aria-label",
                    "Switch to " +
                        (theme === "light" ? "dark" : "light") +
                        " theme",
                );
            label();

            let schemeTimer;
            button.addEventListener("click", () => {
                root.classList.add("theme-ready");
                theme = theme === "light" ? "dark" : "light";
                root.dataset.theme = theme;
                label();
                clearTimeout(schemeTimer);

                const reduced = matchMedia(
                    "(prefers-reduced-motion: reduce)",
                ).matches;
                schemeTimer = setTimeout(
                    () => {
                        root.style.colorScheme = theme;
                    },
                    reduced ? 0 : 220,
                );
				
                try {
                    localStorage.setItem("theme", theme);
                } catch {}
            });
        },
        { once: true },
    );
})();
