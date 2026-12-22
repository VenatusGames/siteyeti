// Specular highlight follows the pointer across glass surfaces.
for (const el of document.querySelectorAll('.card, .product, #contact-form, .flow')) {
  el.addEventListener('pointermove', event => {
    const box = el.getBoundingClientRect();
    el.style.setProperty('--mx', event.clientX - box.left + 'px');
    el.style.setProperty('--my', event.clientY - box.top + 'px');
  });
}

const header = document.querySelector('.header');
const nav = header.querySelector('nav');
const links = [...nav.querySelectorAll('a')];
const sections = [...document.querySelectorAll('main > section')];
const pill = document.createElement('span');
pill.className = 'nav-pill';
pill.setAttribute('aria-hidden', 'true');
nav.prepend(pill);

const cue = document.querySelector('.scroll-link');
let active = 0;
let drag;
let selected = null;
function settleNav() {
  selected = null;
  if (!drag) movePill(active);
}
document.addEventListener('scrollend', settleNav);
nav.addEventListener('click', event => {
  const index = links.indexOf(event.target.closest('a'));
  if (index < 0 || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
  selected = index === active ? null : index;
  movePill(index);
});
function movePill(index) {
  const link = links[index];
  pill.style.width = link.offsetWidth + 'px';
  pill.style.translate = link.offsetLeft + 'px';
}

function syncSection() {
  header.classList.toggle('at-home', scrollY < 8);
  const index = Math.max(0, sections.findLastIndex(section =>
    section.getBoundingClientRect().top < innerHeight * .5));
  if (index === active) return;
  cue.classList.toggle('passed', index !== 0);
  links[active].removeAttribute('aria-current');
  active = index;
  links[active].setAttribute('aria-current','location');
  if (!drag && selected === null) movePill(active);
}
new ResizeObserver(() => movePill(active)).observe(nav);
window.addEventListener('resize', syncSection);
window.addEventListener('pageshow', syncSection);
syncSection();

// The entire rail accepts a grab. Leave short presses to the native links.
nav.addEventListener('dragstart', event => event.preventDefault());
nav.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || event.metaKey || event.ctrlKey) return;
  drag = { id: event.pointerId, start: event.clientX };
  event.target.setPointerCapture(event.pointerId);
});
nav.addEventListener('pointermove', event => {
  if (event.pointerId !== drag?.id) return;
  if (!drag.moved && Math.abs(event.clientX - drag.start) < 5) return;
  if (!drag.moved) nav.setPointerCapture(event.pointerId);
  drag.moved = true;
  nav.classList.add('dragging');
  const first = links[0];
  const step = links[1].offsetLeft - first.offsetLeft;
  const x = event.clientX - nav.getBoundingClientRect().left - nav.clientLeft;
  const position = (x - first.offsetLeft - first.offsetWidth / 2) / step;
  const slot = Math.max(0, Math.min(links.length - 1, position));
  drag.index = Math.round(slot);
  pill.style.translate = first.offsetLeft + step * slot + 'px';
});
function release(event) {
  if (event.pointerId !== drag?.id) return;
  const { moved, index } = drag;
  drag = null;
  nav.classList.remove('dragging');
  if (moved && event.type === 'pointerup') {
    links[index].click();
  } else movePill(active);
}
nav.addEventListener('pointerup', release);
nav.addEventListener('pointercancel', release);
nav.addEventListener('lostpointercapture', event => {
  if (event.target === nav) release(event);
});

// A floating thumb leaves no gutter in the background when it fades.
const thumb = document.createElement('div');
thumb.className = 'scroll-thumb';
thumb.setAttribute('aria-hidden','true');
document.body.append(thumb);
document.documentElement.classList.add('overlay-scroll');
let grab;
let range;
let travel;
function sizeThumb() {
  range = document.documentElement.scrollHeight - innerHeight;
  const track = innerHeight - 20;
  const height = Math.max(44, track * innerHeight / (innerHeight + range));
  travel = track - height;
  thumb.style.height = height + 'px';
  thumb.hidden = range <= 0;
  positionThumb();
}
function positionThumb() {
  const progress = range > 0 ? Math.min(1, Math.max(0, scrollY / range)) : 0;
  thumb.style.translate = '0 ' + progress * travel + 'px';
}
new ResizeObserver(sizeThumb).observe(document.body);
window.addEventListener('resize', sizeThumb);
sizeThumb();
thumb.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  thumb.setPointerCapture(event.pointerId);
  thumb.classList.add('held');
  grab = { id:event.pointerId, y:event.clientY, top:scrollY };
});
thumb.addEventListener('pointermove', event => {
  if (event.pointerId !== grab?.id) return;
  window.scrollTo({top:grab.top + (event.clientY - grab.y) * range / travel, behavior:'instant'});
});
thumb.addEventListener('lostpointercapture', () => {
  grab = null;
  thumb.classList.remove('held');
});

let wheelTarget = null;
let fadeTimer;
document.addEventListener('scroll', () => {
  syncSection();
  positionThumb();
  document.documentElement.classList.add('scrolling');
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    document.documentElement.classList.remove('scrolling');
    wheelTarget = null;
    settleNav();
  }, 650);
});
document.addEventListener('scrollend', () => { wheelTarget = null; });

// Keep native scrolling inside sections. Only offer a jump if the bottom
// was already visible when a new swipe began, including with browser bars open.
const mobileScroll = matchMedia('(pointer:coarse), (max-width:740px)');
let advanceSwipe;
document.addEventListener('touchstart', event => {
  advanceSwipe = null;
  if (!mobileScroll.matches || event.touches.length !== 1 ||
      event.target.closest('dialog, nav, input, textarea, select') ||
      window.visualViewport?.scale > 1) return;

  const height = window.visualViewport?.height ?? innerHeight;
  const index = sections.findIndex(section => {
    const bottom = section.getBoundingClientRect().bottom;
    return bottom >= height * .65 && bottom <= height + 1;
  });
  if (index < 0 || !sections[index + 1]) return;
  const {clientX, clientY} = event.touches[0];
  advanceSwipe = {next:sections[index + 1], x:clientX, y:clientY, threshold:Math.max(48, height * .1)};
}, {passive:true});

document.addEventListener('touchcancel', () => { advanceSwipe = null; });
document.addEventListener('touchend', event => {
  const swipe = advanceSwipe;
  advanceSwipe = null;
  if (!swipe || event.touches.length) return;
  const {clientX, clientY} = event.changedTouches[0];
  if (swipe.y - clientY <= Math.max(swipe.threshold, Math.abs(swipe.x - clientX))) return;
  requestAnimationFrame(() => {
    // Never pull the reader back if a flick already carried them farther.
    const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    if (swipe.next.getBoundingClientRect().top > inset) {
      swipe.next.scrollIntoView({block:'start'});
    }
  });
}, {passive:true});

// Match the Atlas wheel cadence. Treat the momentum of a trackpad swipe
// as one gesture, and keep oversized sections readable on short screens.
let lastWheel = -Infinity;
let lastDirection = 0;
window.addEventListener('wheel', event => {
  if (mobileScroll.matches || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]') ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  const direction = Math.sign(event.deltaY);
  if (event.target instanceof HTMLTextAreaElement) {
    const field = event.target;
    if (direction < 0 ? field.scrollTop > 0 : field.scrollTop + field.clientHeight < field.scrollHeight - 1) return;
  }
  event.preventDefault();
  const continuing = event.timeStamp - lastWheel < 160 && direction === lastDirection;
  lastWheel = event.timeStamp;
  lastDirection = direction;
  if (continuing) return;

  const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  const bottom = document.documentElement.scrollHeight - innerHeight;
  const stops = sections.map(section => Math.min(bottom, Math.max(0,
    scrollY + section.getBoundingClientRect().top - inset)));
  stops.push(bottom);
  if (direction < 0) stops.reverse();
  const top = wheelTarget ?? scrollY;
  const next = stops.find(y => (y - top) * direction > 2);
  if (next === undefined) return;
  const available = innerHeight - (top < 2 || next === 0 ? 0 : inset);
  const destination = Math.abs(next - top) > available + 48
    ? top + direction * Math.max(80, available - 48) : next;
  if ('onscrollend' in document) wheelTarget = destination;
  window.scrollTo({top:destination});
}, {passive:false});
