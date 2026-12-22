// Runs before the stylesheet so the saved theme is applied without a flash.
try {
  const theme = localStorage.getItem("accessfix-theme");
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
} catch {
  // Storage can be disabled; the light theme is still a safe default.
}
