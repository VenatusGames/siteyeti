import {openFiles, unlock} from "./format.js";
import {renderPage} from "./preview.js?v=2";

const $ = selector => document.querySelector(selector);
const catalog = JSON.parse($("#catalog").textContent);
const demos = [];
async function access({number,version}, signal) {
  const url = "https://firestore.googleapis.com/v1/projects/siteyeti-327f1/databases/(default)/documents/demoAccess/" + number;
  const res = await fetch(url, {cache:"no-store",signal});
  if (res.status === 404) return null;
  if (!res.ok) throw Error("Demo service unavailable");
  const {fields} = await res.json();
  return fields.active.booleanValue && fields.version.stringValue === version ? fields.wrapped.stringValue : null;
}
const box = $("dialog"), field = $("#password"), submit = $(".primary"), frame = $("iframe");
let active, files, request;

function selectDemo() {
  request?.abort();
  files = null;
  frame.removeAttribute("srcdoc");
  $("#viewer").hidden = true;
  $("main").inert = $("footer").inert = false;
  box.close();
  field.value = "";
  submit.disabled = false;
  submit.textContent = "Open demo";
  $("[role=alert]").textContent = "";
  active = demos.find(item => item.number === location.hash.slice(1));
  if (!active) return;
  $("#title").textContent = $("nav strong").textContent = "Demo #" + active.number;
  box.showModal();
}
function close() {
  history.replaceState(null, "", location.pathname);
  selectDemo();
}
$("#list").textContent = "Loading demos…";
const results = await Promise.allSettled(catalog.map(demo=>access(demo)));
$("#list").replaceChildren();
for (const [i,demo] of catalog.entries()) {
  if (!results[i].value) continue;
  demos.push(demo);
  const row = document.createElement("li");
  row.innerHTML = '<button class="demo"><span><svg aria-hidden="true"><use href="#lock"/></svg></span>Demo #' + demo.number +
    '<svg aria-hidden="true"><use href="#action-arrow"/></svg></button>';
  row.firstChild.onclick = () => { location.hash = demo.number; };
  $("#list").append(row);
}
if (results.some(r=>r.status==="rejected")) {
  const message=document.createElement("li");
  message.textContent="Some demos couldn’t load. Refresh to try again.";
  $("#list").append(message);
} else if (!demos.length) $("#list").textContent = "There are no demos available right now.";
$("#cancel").onclick = $("#close").onclick = close;
box.oncancel = e => { e.preventDefault(); close(); };
$("#home").onclick = () => { frame.srcdoc = renderPage(files, "index.html"); };
window.addEventListener("message", event => {
  if (!files || event.source !== frame.contentWindow || event.data?.type !== "preview-page") return;
  const {path, hash} = event.data;
  if (typeof path === "string" && files[path]?.[0] === "text/html") frame.srcdoc = renderPage(files, path, hash);
});
$("form").onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled || !active) return;
  const demo = active;
  const {number, path} = demo;
  request = new AbortController();
  const signal = request.signal;
  submit.disabled = true;
  submit.textContent = "Opening…";
  $("[role=alert]").textContent = "";
  const password = field.value;
  field.value = "";
  try {
    const wrapped = await access(demo,signal);
    if (!wrapped) {
      $("[role=alert]").textContent="This demo is locked or has changed. Refresh and try again.";
      return;
    }
    const key = await unlock(demo,password,wrapped);
    const response = await fetch(path, {signal, cache:"no-store"});
    if (!response.ok) throw Error();
    const data = await openFiles(number,key,new Uint8Array(await response.arrayBuffer()));
    if (signal.aborted) return;
    frame.srcdoc = renderPage(data, "index.html");
    files = data;
    box.close();
    $("main").inert = $("footer").inert = true;
    $("#viewer").hidden = false;
    $("#close").focus();
  } catch (error) {
    if (signal.aborted) return;
    $("[role=alert]").textContent = error.name === "OperationError"
      ? "Incorrect password. Try again."
      : "Couldn’t open this demo. Refresh the page and try again.";
    field.focus();
  } finally {
    if (!signal.aborted) {
      submit.disabled = false;
      submit.textContent = "Open demo";
    }
  }
};
window.addEventListener("hashchange", selectDemo);
window.addEventListener("pagehide", () => { if (files || box.open) close(); });
selectDemo();
