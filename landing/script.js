// The only setting. Country code and number, digits only, e.g. "919812345678".
// While it is empty, the buttons show a "number missing" note instead of opening WhatsApp.
const WHATSAPP_NUMBER = "918010558531";

const MESSAGE = {
  hi: "नमस्ते, मुझे अपनी नर्सरी के लिए हरा हिसाब के बारे में जानना है।",
  en: "Hello, I want to know about Hara Hisaab for my nursery.",
};
const root = document.documentElement;
const links = document.querySelectorAll(".js-wa");
const toast = document.querySelector(".toast");
let toastTimer;

function say(hi, en) {
  toast.textContent = root.dataset.lang === "en" ? en : hi;
  toast.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("on"), 3000);
}

function setLang(lang) {
  root.lang = root.dataset.lang = lang;
  document.title = lang === "en" ? "Hara Hisaab: bills, stock and udhaar for nurseries" : "हरा हिसाब: नर्सरी का बिल, स्टॉक और उधार";
  if (WHATSAPP_NUMBER) links.forEach((a) => { a.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(MESSAGE[lang])}`; });
  try { localStorage.setItem("lang", lang); } catch {}
}

document.querySelector("[data-lang-switch]").addEventListener("click", () => setLang(root.dataset.lang === "hi" ? "en" : "hi"));
let saved = null;
try { saved = localStorage.getItem("lang"); } catch {}
setLang(saved === "en" ? "en" : "hi");

if (WHATSAPP_NUMBER) {
  root.dataset.number = "";
  document.querySelectorAll("[data-show-number]").forEach((n) => { n.textContent = "+" + WHATSAPP_NUMBER.replace(/^(91)(\d{5})(\d{5})$/, "$1 $2 $3"); });
} else links.forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  say("WhatsApp नंबर अभी जोड़ना बाकी है", "The WhatsApp number still has to be added");
}));

// iPhone visitors see the iPhone steps first.
if (/iPhone|iPad|iPod/.test(navigator.userAgent)) root.dataset.os = "iphone";

// The video is downloaded only after a tap. Phones get the tall version.
document.querySelector("[data-play]").addEventListener("click", (e) => {
  const video = document.createElement("video");
  video.src = matchMedia("(max-width: 599px)").matches ? "assets/video/intro-tall.mp4" : "assets/video/intro-wide.mp4";
  video.controls = video.autoplay = video.playsInline = true;
  e.currentTarget.replaceWith(video);
  video.focus();
});

// Close the phone menu after a choice.
const menu = document.querySelector(".menu");
menu.addEventListener("click", (e) => { if (e.target.closest("a")) menu.open = false; });
document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.open = false; });

// Sections fade in once; numbers count up once.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function countUp(el) {
  const end = Number(el.dataset.count);
  const start = performance.now();
  (function tick(now) {
    const part = Math.min(1, Math.max(0, now - start) / 900);
    el.textContent = Math.round(end * part);
    if (part < 1) requestAnimationFrame(tick);
  })(start);
}
const show = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (!e.isIntersecting) return;
  show.unobserve(e.target);
  e.target.classList.add("in");
  if (e.target.dataset.count && !calm) countUp(e.target);
}), { threshold: 0.12 });
document.querySelectorAll(".reveal, [data-count]").forEach((el) => show.observe(el));

// Phone: the bottom button shows whenever no other WhatsApp button is on screen.
const sticky = document.querySelector(".sticky");
const seen = new Set();
const watch = new IntersectionObserver((entries) => {
  entries.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
  sticky.hidden = seen.size > 0;
});
document.querySelectorAll(".cta .btn, .faq .head .btn").forEach((b) => watch.observe(b));
