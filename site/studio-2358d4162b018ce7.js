document.querySelector('#copyright-year').textContent = new Date().getFullYear();

const panel = document.querySelector('#panel');
const body = document.querySelector('#panel-body');
const details = {
  website: {
    name:'Custom websites',
    intro:'Imagine a customer looking for your services on their phone.',
    items:[
      'They see your work, compare services, and find answers without having to zoom in.',
      'They pick a time or request a quote right from the service page.',
      'You can change your hours, prices, or photos whenever you need to.'
    ]
  },
  tools: {
    name:'Workflow tools',
    intro:'Here’s how a custom tool could take a quote request from first contact to follow-up.',
    items:[
      'A guided form asks for the details your team needs and flags missing information.',
      'Each submission creates a task, assigns it to the right person, and schedules a reminder.',
      'An analytics portal shows open requests, average response times, and how many quotes turn into jobs.'
    ]
  }
};
function openPanel() {
  document.dispatchEvent(new Event('studio-panel-render'));
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  panel.querySelector('.close').focus({preventScroll:true});
}
const contactForm = document.querySelector('#contact-form');
function setupDelivery(contactForm, consult = false) {
  const sendButton = contactForm.querySelector('button[type="submit"]');
  const note = contactForm.querySelector('[role=status]');
  const mailLink = contactForm.querySelector('a[href^="mailto:"]');
  const endpoint = new URL(contactForm.action);
  endpoint.pathname = '/ajax' + endpoint.pathname;
  const localFile = location.protocol === 'file:';
  const label = localFile ? 'Open email app' : consult ? 'Request consult' : 'Send message';
  const sendLabel = sendButton.querySelector('strong');
  sendLabel.textContent = label;

  function setStatus(text = '', error = false) {
    note.textContent = text;
    note.classList.toggle('error', error);
    if (text && sendButton.getBoundingClientRect().bottom > 0 &&
        sendButton.getBoundingClientRect().top < innerHeight &&
        (consult || note.getBoundingClientRect().bottom > innerHeight)) {
      note.scrollIntoView({block:'nearest'});
    }
  }

  function emailDraft() {
    const values = new FormData(contactForm);
    const subject = 'siteYeti inquiry — ' + values.get('topic');
    const message = [
      (consult ? 'Preferred days and times: ' : '') + values.get('message').trim(), '',
      values.get('name').trim(), values.get('email').trim()
    ].join('\r\n');
    return mailLink.href + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message);
  }
  mailLink.addEventListener('click', event => {
    event.preventDefault();
    location.href = emailDraft();
  });
  contactForm.addEventListener('input', event => {
    event.target.setCustomValidity('');
    setStatus();
  });
  contactForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (sendButton.disabled) return;
    for (const key of ['name','message']) {
      const field = contactForm.elements.namedItem(key);
      if (!field.value.trim()) {
        field.setCustomValidity(key === 'name' ? 'Please enter your name.' : consult ? 'Please enter your availability.' : 'Please enter a message.');
        contactForm.reportValidity();
        return;
      }
    }
    // A file preview has no website origin for the form service.
    if (localFile) {
      setStatus('Finish sending in your email app. If it didn’t open, email us directly.');
      location.href = emailDraft();
      return;
    }

    const data = new FormData(contactForm);
    const controller = new AbortController();
    // A slow relay can still deliver the email. Keep the original request in flight.
    const waiting = setTimeout(() => {
      setStatus('Still waiting for confirmation. Please keep this page open.');
    }, 8000);
    const timeout = setTimeout(() => controller.abort(), 60000);
    sendButton.disabled = true;
    sendLabel.textContent = 'Sending…';
    contactForm.setAttribute('aria-busy','true');
    setStatus();
    try {
      const response = await fetch(endpoint, {
        method:'POST', headers:{Accept:'application/json'}, body:data, signal:controller.signal
      });
      const result = await response.json();
      if (/activat|confirm your email/i.test(result.message || '')) {
        setStatus('The form is awaiting activation. Please email us directly.', true);
        return;
      }
      if (!response.ok || !(result.success === true || result.success === 'true')) {
        throw new Error('Submission not confirmed');
      }
      // Preserve any edits made while the previous message was in flight.
      const current = new FormData(contactForm);
      if ([...data].every(([key,value]) => current.get(key) === value)) contactForm.reset();
      setStatus(consult ? 'Request submitted. We’ll confirm a time by email.' : 'Thanks! Your message was submitted.');
    } catch {
      setStatus(controller.signal.aborted
        ? 'Confirmation took too long. Your message may have gone through. We’ve kept your details here.'
        : 'We couldn’t confirm delivery. Your details are still here. You can use the email link to send them directly.', true);
    } finally {
      clearTimeout(waiting);
      clearTimeout(timeout);
      sendButton.disabled = false;
      sendLabel.textContent = label;
      contactForm.removeAttribute('aria-busy');
    }
  });
  return {sendButton, setStatus};
}
const {sendButton, setStatus} = setupDelivery(contactForm);

// Play once as the steps come into view. Replay uses the same timeline.
const flow = document.querySelector('.flow');
flow.classList.add('running', 'waiting');
const processObserver = new IntersectionObserver(entries => {
  if (!entries.some(entry => entry.intersectionRatio >= .28)) return;
  flow.classList.remove('waiting');
  processObserver.disconnect();
}, { threshold:.28 });
processObserver.observe(flow);
document.querySelector('.flow-replay').addEventListener('click', () => {
  processObserver.disconnect();
  flow.classList.remove('running', 'waiting');
  void flow.offsetWidth;
  flow.classList.add('running');
});

const consultation = document.querySelector('#consultation');
const requestForm = consultation.querySelector('form');
requestForm.action = contactForm.action;
requestForm.method = contactForm.method;
setupDelivery(requestForm, true);
document.querySelector('.consult button').addEventListener('click', () => {
  consultation.showModal();
  consultation.scrollTop = 0;
  document.dispatchEvent(new Event('studio-panel-render'));
});
consultation.querySelector('.close').addEventListener('click', () => consultation.close());
consultation.addEventListener('click', event => {
  if (event.target !== consultation) return;
  const rect = consultation.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) consultation.close();
});


document.querySelectorAll('[data-detail]').forEach(button => {
  button.addEventListener('click', () => {
    const key = button.dataset.detail;
    const item = details[key];
    body.innerHTML = '<div class="eyebrow"><i></i>Our services</div><h2 id="panel-title">' + item.name + '<span>.</span></h2><p>' + item.intro + '</p><ul>' + item.items.map(line => '<li>' + line + '</li>').join('') + '</ul><button class="button glass ice">Start a project <svg class="arrow arrow-right" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><use href="#action-arrow"/></svg></button>';
    body.querySelector('button').addEventListener('click', () => {
      panel.close();
      contactForm.elements.topic.value = key === 'tools' ? 'Workflow tool' : 'Website';
      if (!sendButton.disabled) setStatus();
      location.hash = '#contact';
    });
    openPanel();
  });
});
panel.querySelector('.close').addEventListener('click', () => panel.close());
panel.addEventListener('click', event => {
  const box = panel.getBoundingClientRect();
  if (event.target === panel && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) panel.close();
});

// Full-page captures travel one preview window every four seconds.
// Relative distances keep the current frame stable during rotation.
for (const product of document.querySelectorAll('.product')) {
  const frame = product.querySelector('.preview');
  const image = frame.querySelector('img');
  const name = product.querySelector('h3').textContent;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'preview-toggle';
  frame.append(toggle);
  const height = Number(image.getAttribute('height'));
  const distance = (height - 800) / height;
  let tour;
  function state(playing) {
    toggle.setAttribute('aria-label', (playing ? 'Pause ' : 'Play ') + name + ' preview');
    toggle.classList.toggle('playing', playing);
    product.classList.toggle('previewing', playing);
  }
  function play() {
    if (!tour) {
      tour = image.animate([
        { transform: 'translateY(0)' },
        { transform: 'translateY(-' + distance * 100 + '%)' }
      ], { duration: (height / 800 - 1) * 4000, fill: 'forwards' });
      tour.onfinish = () => state(false);
    } else tour.play();
    state(true);
  }
  function reset() {
    if (!tour) return;
    const position = getComputedStyle(image).transform;
    tour.cancel();
    tour = null;
    state(false);
    if (!reduced.matches && product.getBoundingClientRect().bottom > 0) {
      image.animate([{transform:position},{transform:'none'}], {duration:460, easing:'ease-out'});
    }
  }
  state(false);
  toggle.addEventListener('click', () => {
    if (tour?.playState === 'running') {
      tour.pause();
      state(false);
    } else play();
  });
  product.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse' && !reduced.matches && !tour) play();
  });
  product.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') reset();
  });
  reduced.addEventListener('change', reset);
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) reset();
  }).observe(frame);
}

// Roll in with alternate planted steps. Both shoulders move with the torso.
function pushSnowball(scene, reduced) {
  const group = scene.querySelector('.rolling');
  const body = scene.querySelector('.snow-effort');
  const head = scene.querySelector('.push-head');
  const legs = [...scene.querySelectorAll('.snow-step')];
  const box = scene.getBoundingClientRect();
  const space = (document.documentElement.clientWidth - box.right) * 360 / box.width;
  const steps = box.width > 180 && space >= 148 ? 4 : 2;
  const stride = Math.min(44, Math.max(0, space - 4) / steps);
  const start = performance.now();
  let frame;
  function draw(now) {
    const time = Math.min(1, (now - start) / (steps * 500));
    const progress = reduced.matches ? 1 : time * time * (3 - 2 * time);
    const phase = progress * steps;
    const remaining = (steps - phase) * stride;
    const lift = Math.sin(Math.PI * (phase % 1));
    const lean = Math.sin(Math.PI * progress);
    group.setAttribute('transform', `translate(${remaining} 0)`);
    body.setAttribute('transform', `rotate(${1.6 * lean - 2.5 * lift} 194 103)`);
    head.setAttribute('transform', `rotate(${5 * lean - 3 * lift} 275 113)`);

    const travel = stride * (1 - Math.abs(1 - phase % 2));
    legs.forEach((leg, i) => {
      const raised = Math.floor(phase) % 2 !== i;
      const x = i ? 306 - travel : 249 + travel;
      const y = raised ? 196 - lift * 12 : 196;
      leg.firstElementChild.setAttribute('transform', `translate(${x} ${y}) rotate(${raised ? -lift * 12 : 0})`);
      leg.lastElementChild.setAttribute('d', i
        ? `M262 155L${x-12} ${y-11}q14 1 22-8L291 142Z`
        : `M251 146L${x-10} ${y-18}q10 9 22 6L279 153Z`);
    });
    if (progress < 1) frame = requestAnimationFrame(draw);
    else scene.classList.add('resting');
  }
  draw(start);
  return () => cancelAnimationFrame(frame);
}

// Carry a finished head to the third snowman. Abom steps in and out;
// the elbow is the intersection of two equal-length arm segments.
function buildSnowFamily(scene, reduced) {
  const maker = scene.querySelector('.snow-maker');
  const body = maker.querySelector('.maker-body');
  const face = maker.querySelector('.maker-head');
  const feet = maker.querySelectorAll('.maker-boot');
  const snowball = scene.querySelector('.last-head');
  const sleeves = maker.querySelectorAll('.maker-arm');
  const paws = scene.querySelectorAll('.maker-paw');
  const smooth = (t, a, b) => {
    const u = Math.max(0, Math.min(1, (t-a)/(b-a)));
    return u*u*(3-2*u);
  };
  const start = performance.now();
  let frame;
  function draw(now) {
    const t = reduced.matches ? 1 : Math.min(1, Math.max(0, now-start)/3400);
    const reach = smooth(t,.2,.54);
    const settle = smooth(t,.54,.66);
    const release = smooth(t,.68,.91);
    const lift = smooth(t,.08,.49);
    const carry = 1-release;
    const bounce = Math.sin(Math.PI*smooth(t,.87,1));
    const travel = reach*carry;
    const step = Math.sin(Math.PI*travel);
    const x = 284-69*reach;
    const y = 115-46*lift+11.46*settle;
    // Stop short of the branch and lean in for the last part of the lift.
    const mx = 330 + 12*(1-lift) - 22*travel;
    const my = 166 + (4-9*lift)*carry - 3*step - 3*bounce;
    maker.setAttribute('transform', `translate(${mx} 166)`);
    body.setAttribute('transform', `translate(0 ${my-166})`);
    face.setAttribute('transform', `translate(${-7*travel} 0) rotate(${14*lift*carry+4*bounce} 0 -60)`);
    snowball.setAttribute('transform', `translate(${(x-215)/.91} ${(y-166)/.91})`);

    feet.forEach((foot,i) => {
      const swing = Math.sin(Math.PI*2*travel)*(i ? 1 : -1);
      const up = (t < .68 ? swing : -swing);
      foot.setAttribute('transform', `translate(${(i?21:-21)+8*swing} ${-Math.max(0,up)*6}) scale(${i?-1:1} 1)`);
    });

    sleeves.forEach((arm,i) => {
      const side = i ? 1 : -1;
      const sx = i ? 5 + 19*release - 16*travel : -24 - 7*travel;
      const sy = -57;
      // Tuck the lower paw in and keep it high until it has cleared the twig.
      const arc = i ? 0 : 4*release*carry;
      const wx = (x+(i?29:12+5*reach)-mx)*carry + side*38*release + 8*arc;
      const wy = (y+(i?5:23)-my)*carry - 22*release - 15*arc;
      const dx = wx-sx, dy = wy-sy;
      const length = Math.hypot(dx,dy);
      const bend = side*Math.sqrt(Math.max(0,27*27-length*length/4))/length;
      const ex = (sx+wx)/2 + dy*bend;
      const ey = (sy+wy)/2 - dx*bend;
      const path = `M${sx} ${sy}Q${ex} ${ey} ${wx} ${wy}`;
      arm.firstElementChild.setAttribute('d',path);
      arm.lastElementChild.setAttribute('d',path);
      paws[i].setAttribute('transform', `translate(${mx+wx} ${my+wy}) rotate(${carry*(i?92:135)}) scale(.68)`);
    });
    if (t < 1) frame = requestAnimationFrame(draw);
    else scene.classList.add('resting');
  }
  draw(start);
  return () => cancelAnimationFrame(frame);
}

const mascotMotion = matchMedia('(prefers-reduced-motion: reduce)');
for (const scene of document.querySelectorAll('.builder-yeti,.snow-push,.abom,.snow-family')) {
  const replay = scene.parentElement.querySelector('.scene-replay');
  let stop;
  function play() {
    stop?.();
    scene.classList.remove('arriving', 'resting');
    void scene.getBoundingClientRect();
    scene.classList.add('arriving');
    if (scene.matches('.snow-push')) stop = pushSnowball(scene, mascotMotion);
    if (scene.matches('.snow-family')) stop = buildSnowFamily(scene, mascotMotion);
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (!mascotMotion.matches) play();
  }, {rootMargin:'0px 0px 24px 0px'});
  observer.observe(scene);
  replay?.addEventListener('click', play);
}
