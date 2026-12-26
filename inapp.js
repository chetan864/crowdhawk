// True inside the Android app from Google Play. The app opens this same site, so it always shows the live version.
// Google Play doesn't let an app sell extras through another payment company, so prices and buying stay on the website.
(() => {
  let play = false;
  try {
    play = new URLSearchParams(location.search).get("src") === "play" || document.referrer.startsWith("android-app://io.github.chetan864.crowdhawk") || sessionStorage.getItem("crowdhawk.play") === "1";
    if (play) sessionStorage.setItem("crowdhawk.play", "1");
  } catch { /* storage blocked */ }
  window.inPlayApp = play;
  if (play) document.documentElement.classList.add("play");
})();
