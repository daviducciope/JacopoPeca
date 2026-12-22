export function isAdminPath(path: string) {
  return path === "/admin" || path.startsWith("/admin/");
}

// Only the tab opened from the admin keeps the preview flag.
export function isPreview() {
  if (typeof window === "undefined") return false;
  try {
    return location.hash === "#jp-preview" || sessionStorage.getItem("jp-preview") === "1";
  } catch {
    return location.hash === "#jp-preview";
  }
}
