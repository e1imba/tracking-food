export const key = "tracking-food-theme";
// Run before paint. CSS handles OS changes whenever no override is set.
export const themeBootstrap = `try {
  const theme = localStorage.getItem("${key}");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;
