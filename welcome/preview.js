import {decode} from "./format.js";

// Render static exports inside an opaque sandbox. The frame receives one page
// and its resources, never the password or the key used to open the package.
export function renderPage(files, path, hash = "") {
  const base = new URL(path, "https://preview.invalid/");
  const text = name => new TextDecoder().decode(decode(files[name][1]));
  const doc = document.implementation.createHTMLDocument();
  doc.documentElement.innerHTML = text(path);
  const local = (ref, source = base) => {
    if (!ref || ref.startsWith("#") || /^(data|blob|mailto|tel|javascript):/i.test(ref)) return;
    const url = new URL(ref,source);
    if (url.origin !== base.origin) return;
    const name = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith("/") ? "index.html" : "");
    if (Object.hasOwn(files,name)) return {name, url};
  };
  function asset(ref, source) {
    const file = local(ref, source);
    if (!file) return ref;
    const [type,bytes] = files[file.name];
    return "data:" + type + ";base64," + bytes + file.url.hash;
  }
  const css = (body, url) => body.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi,
    (full, quote, ref) => local(ref,url) ? 'url("' + asset(ref,url) + '")' : full);
  for (const el of doc.querySelectorAll("base,link[rel=preload],link[rel=modulepreload],meta[http-equiv=refresh]")) el.remove();
  for (const el of doc.querySelectorAll("style")) el.textContent = css(el.textContent,base);
  for (const el of doc.querySelectorAll("[style]")) el.setAttribute("style",css(el.getAttribute("style"),base));
  for (const el of doc.querySelectorAll("link[href]")) {
    const file = local(el.getAttribute("href"));
    if (!file) continue;
    if (el.rel === "stylesheet") {
      const style = doc.createElement("style");
      style.media = el.media;
      style.textContent = css(text(file.name),file.url);
      el.replaceWith(style);
    } else el.href = asset(el.getAttribute("href"));
  }
  for (const el of doc.querySelectorAll("[src],[poster],image[href],use[href]")) {
    for (const attr of ["src","poster","href"]) {
      if (el.hasAttribute(attr)) el.setAttribute(attr,asset(el.getAttribute(attr)));
    }
  }
  for (const el of doc.querySelectorAll("[srcset]")) {
    const srcset = el.getAttribute("srcset");
    if (!srcset.includes("data:")) el.setAttribute("srcset",srcset.replace(/(^|,\s*)([^\s,]+)/g,(_,prefix,src)=>prefix+asset(src)));
  }
  for (const link of doc.querySelectorAll("a[href]")) {
    const ref = link.getAttribute("href");
    const file = local(ref);
    if (ref.startsWith("#")) link.dataset.anchor = ref;
    else if (file && files[file.name][0] === "text/html") {
      link.dataset.page = file.name;
      link.dataset.anchor = file.url.hash;
      link.setAttribute("href","#");
    } else if (file) link.setAttribute("href",asset(ref));
    else if (/^https?:/i.test(ref)) {
      link.setAttribute("target","_blank");
      link.setAttribute("rel","noopener noreferrer");
    }
  }
  // Support scripts that set image.src at runtime, such as a canvas intro.
  const images = {};
  for (const [name,[type,bytes]] of Object.entries(files)) {
    if (type.startsWith("image/")) images[new URL(name,base.origin).href]="data:"+type+";base64,"+bytes;
  }
  function bridge(base, images, hash, pages) {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,"src");
    Object.defineProperty(HTMLImageElement.prototype,"src", {...descriptor,set(value) {
      const key = new URL(value,base).href;
      descriptor.set.call(this,images[key] || value);
    }});
    function scroll(target) {
      const id = decodeURIComponent(target.slice(1));
      if (id) document.getElementById(id)?.scrollIntoView();
      else window.scrollTo(0,0);
    }
    document.addEventListener("click",e=>{
      const a = e.target.closest("a[href]");
      if (!a || e.defaultPrevented) return;
      // Search results and gallery captions may be created after the HTML was parsed.
      if (!a.hasAttribute("data-anchor")) {
        const ref = a.getAttribute("href");
        if (/^https?:/i.test(ref)) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          return;
        }
        if (!ref || /^(?:data|blob|mailto|tel):/i.test(ref)) return;
        const url = new URL(ref,base);
        const path = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith("/") ? "index.html" : "");
        if (url.origin !== new URL(base).origin || !pages.includes(path)) return;
        e.preventDefault();
        parent.postMessage({type:"preview-page",path,hash:url.hash},"*");
        return;
      }
      e.preventDefault();
      if (a.dataset.page) parent.postMessage({type:"preview-page",path:a.dataset.page,hash:a.dataset.anchor},"*");
      else { location.hash = a.dataset.anchor; scroll(a.dataset.anchor); }
    });
    if (hash) {
      location.hash = hash;
      addEventListener("load",()=>scroll(hash),{once:true});
    }
  }
  const script = doc.createElement("script");
  script.textContent = "(" + bridge.toString() + ")(..." + JSON.stringify([base.href,images,hash,Object.keys(files).filter(name=>files[name][0]==="text/html")]).replaceAll("<","\\u003c") + ")";
  doc.head.prepend(script);
  return "<!doctype html>" + doc.documentElement.outerHTML;
}
