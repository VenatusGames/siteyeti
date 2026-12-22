const menu = document.querySelector('.menu');
const nav = document.querySelector('nav');
const resources = nav.querySelector('details');
const hero = document.querySelector('.hero');
const truck = hero.querySelector('.truck');
const message = hero.querySelector('.message');
const replay = hero.querySelector('.replay');
const lighting = hero.querySelector('.lighting');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function setMenu(open) {
  menu.setAttribute('aria-expanded', open);
  nav.classList.toggle('open', open);
  if (!open) resources.open = false;
}
menu.onclick = () => setMenu(!nav.classList.contains('open'));
document.addEventListener('click', event => {
  if (!resources.contains(event.target)) resources.open = false;
  if (!menu.contains(event.target) && (!nav.contains(event.target) || event.target.closest('a'))) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (resources.open) {
    resources.open = false;
    resources.querySelector('summary').focus();
  } else if (nav.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});
document.addEventListener('focusin', event => {
  if (!resources.contains(event.target)) resources.open = false;
  if (!nav.contains(event.target) && !menu.contains(event.target)) setMenu(false);
});

function setLighting(day) {
  hero.classList.toggle('day',day);
  const label = day ? 'Switch to night' : 'Switch to daylight';
  lighting.title = label;
  lighting.setAttribute('aria-label', label);
  lighting.querySelector('use').setAttribute('href', day ? '#moon' : '#sun');
}
try { setLighting(sessionStorage.getItem('dg-light') === 'day'); } catch {}
lighting.onclick = () => {
  const day = !hero.classList.contains('day');
  setLighting(day);
  try { sessionStorage.setItem('dg-light',day ? 'day' : 'night'); } catch {}
};

let frame, driveWidth;
function finish() {
  cancelAnimationFrame(frame);
  document.documentElement.classList.remove('intro');
  truck.classList.remove('driving');
  truck.style.removeProperty('transform');
  truck.style.removeProperty('--angle');
  message.style.removeProperty('clip-path');
  message.querySelector('h1').style.removeProperty('transform');
  message.querySelector('h1').style.removeProperty('opacity');
  message.querySelectorAll('p,.actions').forEach(el => el.style.removeProperty('opacity'));
}

function parkTruck() {
  const logo = message.querySelector('h1');
  const copy = message.querySelectorAll('p,.actions');
  const parked = truck.getBoundingClientRect();
  const full = logo.getBoundingClientRect();
  const mobile = matchMedia('(max-width:740px)').matches;
  // Fit the whole mark behind the opaque compactor before exposing it.
  const scale = Math.min(1, parked.height * .43 / full.height);
  const center = full.left + full.width / 2;
  const startX = mobile ? parked.left + parked.width * .25 : center;
  const startY = parked.top + parked.height * .32;
  const smooth = t => {
    const u = Math.min(1,Math.max(0,t));
    return u*u*(3-2*u);
  };
  const start = performance.now();
  truck.classList.add('driving');
  function tick(now) {
    const t = Math.max(0,(now - start) / 3350);
    if (t >= 1) return finish();
    const brake = mobile ? .37 : .55;
    const progress = t < brake ? 2*t/(1+brake) : 1-(1-t)**2/(1-brake**2);
    const x = (progress-1) * (parked.right + 12);
    const bounce = Math.sin(x/25)*Math.min(.8,-x/60);
    truck.style.transform = 'translate3d('+x+'px,'+bounce+'px,0)';
    truck.style.setProperty('--angle', x/(parked.width*.07)+'rad');
    // After full coverage, only the real truck silhouette masks the logo.
    const covered = parked.left + x + .43*parked.width >= startX;
    logo.style.opacity = covered ? '1' : '0';
    const grow = smooth((t - (mobile ? .64 : .60)) / .32);
    const dx = (startX-center)*(1-grow);
    const dy = (startY-full.top-full.height/2)*(1-grow);
    logo.style.transform = 'translate('+dx+'px,'+dy+'px) scale('+(scale+(1-scale)*grow)+')';
    copy.forEach(el => el.style.opacity = smooth((t-.83)/.16));
    frame = requestAnimationFrame(tick);
  }
  tick(start);
}

function drive() {
  finish();
  const screen = hero.clientWidth;
  driveWidth = screen;
  if (!document.body.classList.contains('inside')) return parkTruck();
  const width = truck.getBoundingClientRect().width;
  const distance = screen + width + 24;
  const duration = 1850;
  const start = performance.now();
  truck.classList.add('driving');

  function tick(now) {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    if (t === 1) return finish();
    // Slow slightly at mid-pass, then continue beyond the right edge.
    const progress = t + .038 * Math.sin(2 * Math.PI * t);
    const x = progress * distance - width - 12;
    const bounce = Math.sin(x / 32) * .8;
    truck.style.transform = 'translate3d(' + x + 'px,' + bounce + 'px,0)';
    truck.style.setProperty('--angle', x / (width * .07) + 'rad');
    // The cut stays INSIDE the solid red body. The truck's sloping
    // rear silhouette, not the rectangular clip, uncovers the letters.
    const cut = Math.max(0, Math.min(screen, x + width * .23));
    message.style.clipPath = 'inset(0 ' + (screen - cut) + 'px 0 0)';
    frame = requestAnimationFrame(tick);
  }
  tick(start);
}
replay.onclick = drive;
reduced.addEventListener('change', finish);
message.addEventListener('focusin', finish);
window.addEventListener('resize', () => {
  if (truck.classList.contains('driving') && hero.clientWidth !== driveWidth) finish();
});
if (document.documentElement.classList.contains('intro')) {
  Promise.all([...hero.querySelectorAll('img')].map(image => image.decode()))
    .then(() => { if (!reduced.matches && document.documentElement.classList.contains('intro')) drive(); })
    .catch(finish);
}

const contact = document.querySelector('#contact-form');
if (contact) contact.addEventListener('submit', event => {
  event.preventDefault();
  const body = Array.from(new FormData(contact), ([key,value]) => key + ': ' + value.trim()).join('\r\n\r\n');
  contact.querySelector('[role="status"]').textContent = 'Send the draft in your email app. If it did not open, email tldel@yahoo.com or use the web form above.';
  location.href = 'mailto:tldel@yahoo.com?subject=Website%20inquiry&body=' + encodeURIComponent(body);
});

const search = document.querySelector('#search');
if (search) {
  const year = document.querySelector('#year');
  const clear = document.querySelector('#clear');
  const notices = [...document.querySelectorAll('.notice')];
  function filter() {
    const words = search.value.trim().toLowerCase().split(/\s+/);
    let total = 0;
    notices.forEach(notice => {
      const text = notice.textContent.toLowerCase();
      notice.hidden = !notice.querySelector('time').dateTime.startsWith(year.value)
        || !words.every(word => text.includes(word));
      notice.open = !notice.hidden && total === 0;
      if (!notice.hidden) total++;
    });
    document.querySelector('#count').textContent = total ? total + (total === 1 ? ' notice' : ' notices') : 'No matching notices';
    clear.hidden = !year.value && !search.value;
  }
  search.oninput = year.onchange = filter;
  clear.onclick = () => {
    search.value = year.value = '';
    filter();
    search.focus();
  };
  filter();
  function showLinkedNotice() {
    const selected = document.getElementById(location.hash.slice(1));
    if (!selected?.classList.contains('notice')) return;
    search.value = year.value = '';
    filter();
    notices.forEach(item=>item.open=item===selected);
    selected.scrollIntoView({block:'start',behavior:'instant'});
  }
  showLinkedNotice();
  window.addEventListener('hashchange',showLinkedNotice);
}
