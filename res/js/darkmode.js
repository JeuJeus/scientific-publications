const toggleTheme = () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const targetTheme = currentTheme === 'dark' ? 'light' : 'dark';

    document.documentElement.setAttribute('data-theme', targetTheme);
    localStorage.setItem('theme', targetTheme);
};

const initTheme = () => {
    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

    const initialTheme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', initialTheme);
};

const bindThemeToggles = () => document
    .querySelectorAll('[data-action="toggle-theme"]')
    .forEach(button => button.addEventListener('click', toggleTheme));

/** Follows theme changes made in other tabs; the key is null when the whole storage was cleared. */
const syncTheme = event => {
    if (event.key === 'theme' || event.key === null) initTheme();
};

initTheme();
window.addEventListener('storage', syncTheme);
document.addEventListener('DOMContentLoaded', bindThemeToggles);