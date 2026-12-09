/**
 * Reset the application's scroll container when the user moves to another
 * screen. The shell keeps <main> mounted between views (to preserve the
 * engine and the web runtime), so a new screen would otherwise inherit the
 * previous screen's scroll offset.
 */
export function scrollMainToTop(): void {
  const main = document.getElementById("main-content");
  if (!main) return;
  main.scrollTop = 0;
  main.scrollLeft = 0;
}
