// Positions share the 800 × 267 coordinate system of the original drawing.
const scene = document.querySelector('.yeti-scene');
const logoByline = document.querySelector('.logo-byline');
const taglineEnd = document.querySelector('.tagline-end');
const punchline = taglineEnd.querySelector('em');
const underline = punchline.querySelector('path');
const part = id => scene.querySelector('#' + id);
const sled = part('sled');
const ground = part('snow-ground');
const dust = part('snow-dust');
const leadToes = part('lead-toes');
const sole = part('raised-sole');
const torsoArt = part('upper-body');
const grip = part('grip');
const head = part('fluffy-head');
const eyes = part('open-eyes');
const squint = part('squint');
const happyEyes = part('happy-eyes');
const smile = part('smile');
const belly = part('belly');
const leg = part('lead-leg');
const rope = part('tow-rope').querySelectorAll('path');
const braid = part('braid');
const rearFoot = part('rear-foot');
const leadFoot = part('lead-foot');
const rearShadow = part('rear-shadow');
const leadShadow = part('lead-shadow');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const replay = document.querySelector('.replay');
const pulls = 5;
const stride = 600 / pulls;
const beat = 1140;
const recovery = .29; // Fraction of the next stride spent relaxing the face.
const bounceDuration = 740;
let animation;
let blinkTimer;

function ease(t, from, to) {
  const x = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

// A foot rolls off its toe, swings past the other ankle, then lands heel first.
// Keep horizontal travel separate from weight transfer so each plant is solid.
function step(phase, start, end) {
  const t = Math.max(0, Math.min(1, (phase - start) / (end - start)));
  const swing = ease(t, 0, 1);
  const lift = Math.sin(Math.PI * swing);
  const toeOff = ease(t, 0, .24) * (1 - ease(t, .24, .55));
  const heelStrike = ease(t, .35, .74) * (1 - ease(t, .74, 1));
  return { swing, lift, angle: 16 * toeOff - 19 * heelStrike };
}

// Keep the timing linear here so the eyelids and mouth can ease separately.
function expressionRamp(t, start, peak, release, end) {
  return Math.max(0, Math.min(1, (t - start) / (peak - start), (end - t) / (end - release)));
}

function pose(cycle, phase) {
  // Carry the release over the step boundary, including the last pull.
  const facePhase = cycle > 0 && phase < recovery ? phase + 1 : phase;
  const start = (cycle - pulls) * stride;
  const rear = step(phase, 0, .235);
  const lead = step(phase, .245, .49);
  const last = cycle === pulls - 1;
  const rest = last ? ease(phase, .84, 1) : 0;
  const progress = ease(phase, 0, .52);
  const transfer = .35 * (rear.swing + lead.swing) + .30 * progress;
  const rise = rear.lift + lead.lift;
  const sway = rear.lift - lead.lift;
  const land = ease(phase, .18, .235) * (1 - ease(phase, .235, .32));

  // Settle low, then push through both legs. The load resists the first
  // part of the pull and follows the hands once the rope is taut.
  const brace = ease(phase, .41, .535);
  const push = ease(phase, .53, .735);
  const release = ease(phase, .79, 1);
  const effort = push * (1 - release);
  const crouch = brace * (1 - push);
  const slide = ease(phase, .705, .98);
  const lean = .254 * effort - .072 * crouch + .036 * sway;
  const dip = 10 * crouch + 3 * effort + 3 * land - 5 * rise;
  const draw = 4 * effort - 2 * crouch;
  const sledX = start + stride * slide;
  const walkX = start + stride * transfer + 8 * effort - 6 * crouch + 2 * sway;
  // Once the rope is taut the yeti can keep leaning against it, but his
  // grip cannot advance farther until the runner breaks free.
  const [x,y] = handPosition(lean, dip, draw);
  const reach = Math.sqrt(ropeLength ** 2 - (y - 221) ** 2);
  const limit = 566 + sledX + reach - x;
  const headStep = Math.sin(Math.PI * ease(phase, .035, .282));
  const headFollow = Math.sin(Math.PI * ease(phase, .275, .535));

  return {
    sled: sledX,
    body: Math.min(walkX, limit),
    dip, lean, draw,
    nod: 3.2 * headStep - 3 * headFollow + 2.5 * crouch - 4 * effort,
    bob: 1.8 * land - 2.1 * (headStep + headFollow),
    strain: expressionRamp(facePhase, .29, .65, .76, 1 + recovery),
    joy: 0,
    rearX: start + 622 + (stride - (last ? 22 : 0)) * rear.swing,
    leadX: start + 692 + (stride + (last ? 29 : 0)) * lead.swing,
    rearLift: 17 * rear.lift,
    leadLift: 18 * lead.lift,
    rearAngle: rear.angle,
    leadAngle: lead.angle - 32 * rest,
    time: (cycle + phase) * beat,
    rest
  };
}

// Once the sled stops, crouch, hop on a short arc, then absorb the landing.
// Only the character moves. The shadow and sled stay on the snow.
function celebrate(t) {
  const p = pose(pulls - 1, 1 + recovery);
  const crouch = ease(t, 0, .16) * (1 - ease(t, .16, .25));
  const flight = Math.max(0, Math.min(1, (t - .25) / .48));
  const jump = 4 * flight * (1 - flight);
  const landing = ease(t, .73, .8) * (1 - ease(t, .8, 1));
  p.dip = 8 * crouch - 16 * jump + 5 * landing;
  p.rearLift = 14 * jump;
  p.leadLift = 17 * jump;
  p.rearAngle = 7 * jump;
  p.leadAngle += 16 * (crouch + jump);
  p.nod = 2 * crouch - 4 * jump + 2 * landing;
  p.lean = -.035 * jump;
  p.joy = expressionRamp(t, .015, .36, .61, .99);
  p.time += t * bounceDuration;
  return p;
}

function placeFoot(foot, shadow, x, lift, angle) {
  // The circular heel stays tangent to the ground as the toes roll up.
  const radians = angle * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  const y = 251 - lift - Math.max(0, s * 39);
  foot.setAttribute('transform', `translate(${x} ${y}) rotate(${angle} 10 -10)`);
  shadow.setAttribute('cx', x + 25 + s * 15);
  shadow.setAttribute('rx', 29 - lift * .45 - Math.abs(s) * 12);
  shadow.setAttribute('opacity', 1 - lift / 26);
  // Cuff points are attached to the rotating foot, not the hip.
  return (u,v) => [x + 10 + (u - 10) * c - (v + 10) * s,
                   y - 10 + (u - 10) * s + (v + 10) * c];
}

// The span from the ring to the first hand has a fixed length. Solve for
// sag, then fold spare line back along the snow instead of through the floor.
// Keep the same slack before the pull, even with the longer stride.
const ropeLength = 231;
const segments = 48;
const spanX = new Float64Array(segments + 1);
const spanY = new Float64Array(segments + 1);

function sampleRope(ring, handX, handY, sag) {
  const dx = handX - ring;
  const dy = handY - 221;
  const drop = Math.min(1, sag);
  // Surplus folds behind the runner when the gap is shorter than the drop.
  const fold = Math.max(0, sag - 1) * 90;
  const x1 = dx * (1 - drop) / 3 - fold;
  const x2 = dx * (2 / 3 - drop * .16) - fold * .75;
  const y1 = dy * (1 - drop) / 3 + 21 * drop;
  const y2 = dy * (1 - drop) * 2 / 3 + 56 * drop;
  spanX[0] = ring;
  spanY[0] = 221;
  let length = 0;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments, u = 1 - t;
    const a = 3 * u * u * t, b = 3 * u * t * t;
    spanX[i] = ring + a * x1 + b * x2 + t ** 3 * dx;
    spanY[i] = 221 + a * y1 + b * y2 + t ** 3 * dy;
    length += Math.hypot(spanX[i] - spanX[i-1], spanY[i] - spanY[i-1]);
  }
  return length;
}

function drawRope(ring, hand, farHand) {
  const [x,y] = hand;
  const straight = Math.hypot(x-ring, y-221);
  let low = 0, high = 3;
  if (straight < ropeLength - .001) {
    for (let step = 0; step < 15; step++) {
      const sag = (low + high) / 2;
      if (sampleRope(ring, x, y, sag) < ropeLength) low = sag;
      else high = sag;
    }
  }
  sampleRope(ring, x, y, low);
  let line = `M${ring} 221`;
  let distance = 0;
  let nextThread = 6;
  let threads = '';
  // Space the braid by distance down the curve, even as the slack falls.
  for (let i = 1; i <= segments; i++) {
    const dx = spanX[i] - spanX[i-1], dy = spanY[i] - spanY[i-1];
    const length = Math.hypot(dx,dy);
    line += `L${spanX[i].toFixed(2)} ${spanY[i].toFixed(2)}`;
    while (nextThread <= distance + length) {
      const t = (nextThread - distance) / length;
      const cx = spanX[i-1] + t * dx, cy = spanY[i-1] + t * dy;
      const a = 2.7 * (dx + dy) / length;
      const b = 2.7 * (dy - dx) / length;
      threads += `M${cx-a} ${cy-b}L${cx+a} ${cy+b}`;
      nextThread += 8;
    }
    distance += length;
  }
  for (const stroke of rope) stroke.setAttribute('d', line + 'L' + farHand);
  braid.setAttribute('d', threads);
}

function handPosition(lean, dip, draw) {
  const x = 664 + draw - 680, y = 171 - draw - 186;
  return [680 + x*Math.cos(lean) - y*Math.sin(lean),
          186 + dip + x*Math.sin(lean) + y*Math.cos(lean)];
}

// Reuse SVG particles across replays. Each flake starts at its contact
// point and follows its own arc while the sled continues past it.
const flakes = part('snow-flakes');
function snowBurst(count, spread, height, duration) {
  const particles = Array.from({length:count}, (_, i) => {
    const dot = document.createElementNS(scene.namespaceURI, 'circle');
    const radius = 1.65 + 2.55 * Math.random();
    dot.setAttribute('r', radius);
    dot.setAttribute('fill', i % 3 ? '#f8fdff' : '#bcdef5');
    flakes.append(dot);
    return {
      dot, delay: (i % 4) * 14,
      speed: .62 + Math.random() * .38,
      travel: (.43 + Math.random() * .65) * spread,
      apex: (.4 + Math.random() * .6) * height
    };
  });
  return (age, x, direction) => {
    const gust = 1 + .19 * Math.sin(x * .08);
    for (const flake of particles) {
      const t = (age - flake.delay) / (duration * flake.speed);
      if (t <= 0 || t >= 1) {
        flake.dot.setAttribute('opacity', 0);
        continue;
      }
      flake.dot.setAttribute('cx', x + direction * gust * flake.travel * t);
      flake.dot.setAttribute('cy', 245 - 4 * flake.apex * gust * t * (1-t));
      flake.dot.setAttribute('opacity', ease(t,0,.14) * (1-ease(t,.5,1)));
    }
  };
}
const heelSpray = snowBurst(7, 48, 26, 340);
const toeSpray = snowBurst(7, 44, 23, 335);
const runnerSpray = snowBurst(12, 95, 42, 305);
const trailingSpray = snowBurst(8, 42, 20, 350);

function scatterSnow(time) {
  const cycle = Math.min(pulls - 1, Math.floor(time / beat));
  const age = time - cycle * beat;
  const end = (cycle + 1 - pulls) * stride;
  const last = cycle === pulls - 1;
  const landing = age - (1 + recovery) * beat - .73 * bounceDuration;
  if (landing >= 0) {
    heelSpray(landing, 605, -1);
    toeSpray(landing, 750, 1);
  } else {
    heelSpray(age - .235 * beat, end + (last ? 605 : 627), -1);
    toeSpray(age - .49 * beat, end + (last ? 763 : 737), 1);
  }

  // A skid can carry through the start of the next step.
  const previous = age < .74 * beat;
  const skidAge = age - .74 * beat + (previous ? beat : 0);
  const launch = end - (previous ? 2 : 1) * stride;
  const sprayTime = previous && !cycle ? -1 : skidAge;
  runnerSpray(sprayTime, launch + 581, 1);
  trailingSpray(sprayTime, launch + 28, -1);
}

// Squeeze the eyes into a line before pinching the corners inwards.
function setExpression(pull, bounce) {
  const intensity = Math.max(pull, bounce);
  const close = ease(intensity, .09, .69);
  const pinch = ease(pull, .57, 1);
  const crease = ease(intensity, .46, .65);
  const strain = ease(pull, 0, 1);
  const joy = ease(bounce, 0, 1);
  for (const eye of eyes.children) {
    eye.firstElementChild.setAttribute('transform', `scale(1 ${1 - .84 * close})`);
  }
  eyes.setAttribute('opacity', 1 - ease(intensity, .57, .76));
  squint.setAttribute('opacity', pull ? crease : 0);
  for (const line of squint.children) {
    line.setAttribute('d', `M-8 ${-4.7*pinch} Q0 ${-2*pinch} 7 0 Q0 ${1.4*pinch} -7 ${4.5*pinch}`);
  }
  happyEyes.setAttribute('opacity', bounce ? crease : 0);
  if (bounce) {
    const arc = ease(bounce, .55, 1);
    happyEyes.firstElementChild.setAttribute('d',
      `M669 96Q675 ${94-10*arc} 687 92M731 83Q736 ${80-9*arc} 747 77`);
  }
  smile.setAttribute('d', `M${703+3*strain} ${91+5*strain}
    Q${708-strain} ${98+5*joy-8*strain} ${716-4*strain} ${94+2*joy-5*strain}
    Q${721-4*strain} ${92-4*strain} ${721-2*strain} ${86+6*strain}`);
}

// Impact coincides with the final stop. Use the same clock for replays
// and the reduced-motion end pose, with the lettering's space reserved.
function drawPunchline(ms) {
  logoByline.style.opacity = ease(ms, 45, 390);
  const drop = Math.min(1, Math.max(0, (ms + 210) / 210)) ** 2;
  const squash = ease(ms, 0, 62) * (1 - ease(ms, 62, 165));
  const rebound = ease(ms, 90, 175) * (1 - ease(ms, 175, 325));
  const approach = 1 - drop;
  // Center the unfinished sentence, then make space for the last word.
  taglineEnd.style.translate = 1.22 * (1 - ease(ms, -475, -185)) + 'em';
  punchline.style.opacity = ease(ms, -210, -112);
  punchline.style.transform = `translateY(${-7*approach - 5*rebound}%) scale(${1+.29*approach+.12*squash-.035*rebound}, ${1+.13*approach-.23*squash+.085*rebound})`;
  punchline.style.setProperty('--impact', ease(ms, 0, 45) * (1 - ease(ms, 90, 290)));
  punchline.style.setProperty('--spread', (1.16 + .35 * ease(ms, 0, 290)) + 'em');
  underline.setAttribute('stroke-dashoffset', 105 * (1 - ease(ms, 85, 635)));
}

function render(p) {
  const c = Math.cos(p.lean), s = Math.sin(p.lean);
  const torso = (x,y) => [680 + p.body + (x-680)*c - (y-186)*s,
                          186 + p.dip + (x-680)*s + (y-186)*c];
  const transform = `translate(${p.body} ${p.dip}) rotate(${p.lean * 180 / Math.PI} 680 186)`;
  torsoArt.setAttribute('transform', transform);
  grip.setAttribute('transform', `${transform} translate(${p.draw} ${-p.draw})`);
  head.setAttribute('transform', `translate(0 ${p.bob}) rotate(${p.nod} 691 128)`);
  setExpression(p.strain, p.joy);
  sled.setAttribute('transform', `translate(${p.sled} 0)`);

  // One continuous ground silhouette follows both ends of the scene.
  const left = p.sled + 4;
  const right = p.body + 795;
  ground.setAttribute('d', `M${left} 251 q6 -4 44 -3 H${right-27} q22 -2 27 3
    q3 8 -94 7 L${left+28} 256 q-28 0 -28 -5Z`);
  dust.setAttribute('opacity', .8 * p.rest);
  scatterSnow(p.time);
  drawPunchline(p.time - pulls * beat);
  sole.setAttribute('opacity', p.rest);
  leadToes.setAttribute('transform', `translate(${1.5*p.rest} ${-2.4*p.rest})`);

  const rear = placeFoot(rearFoot, rearShadow, p.rearX, p.rearLift, p.rearAngle);
  const lead = placeFoot(leadFoot, leadShadow, p.leadX, p.leadLift, p.leadAngle);
  // The near thigh comes forward as the legs pass. Keep the hip wide
  // enough to cover the far thigh, even when the heels overlap.
  const crossing = 1 - ease(p.leadX - p.rearX, -30, 60);
  const [farKneeX, farKneeY] = lead(15,-20);
  leg.setAttribute('d', `M${torso(665,179)}
    Q${farKneeX-20},${farKneeY-5} ${lead(-5,-19)}
    Q${lead(-5,-13)} ${lead(2,-16)} Q${lead(7,-7)} ${lead(13,-15)}
    Q${lead(18,-11)} ${lead(23,-19)} Q${lead(30,-14)} ${lead(31,-22)}
    Q${lead(37,-19)} ${lead(36,-25)}
    Q${torso(745 - 23*crossing,199)} ${torso(714,169)} Z`);

  const [tuftX, tuftY] = rear(41,-19);
  const [joinX, joinY] = torso(690 + 28*crossing,209 - 18*crossing);
  const [kneeX, kneeY] = rear(13,-31);
  belly.setAttribute('d', `M${torso(638,147)} Q${torso(610,171)} ${torso(628,192)}
    Q${torso(616,202)} ${torso(633,201)}
    Q${kneeX-12} ${kneeY-7} ${rear(8,-30)}
    Q${rear(10,-28)} ${rear(15,-29)} Q${rear(11,-18)} ${rear(26,-21)}
    Q${rear(27,-12)} ${tuftX} ${tuftY}
    C${tuftX+7} ${tuftY+3} ${joinX-5} ${joinY+10} ${joinX} ${joinY}
    Q${torso(719,191)} ${torso(724,184)} Q${torso(730,191)} ${torso(742,171)}
    Q${torso(752,135)} ${torso(693,124)} Z`);

  drawRope(566 + p.sled, torso(664 + p.draw, 171 - p.draw), torso(721 + p.draw, 156 - p.draw));
}

// At rest the hands and rope stay put. The shoulders rise gently with
// each breath, and the head follows in a slightly longer rhythm.
let idle = false;
let visible = true;
function breathe() {
  const started = performance.now();
  let lastUpdate = 0;
  function tick(now) {
    if (now - lastUpdate >= 32) {
      const time = now - started;
      const lift = .85 * (1 - Math.cos(time * Math.PI / 2100));
      const tilt = .72 * (1 - Math.cos(time * Math.PI / 2850));
      torsoArt.setAttribute('transform', `translate(0 ${-lift})`);
      head.setAttribute('transform', `rotate(${tilt} 691 128)`);
      lastUpdate = now;
    }
    animation = requestAnimationFrame(tick);
  }
  animation = requestAnimationFrame(tick);
}

new IntersectionObserver(([entry]) => {
  if (visible === entry.isIntersecting) return;
  visible = entry.isIntersecting;
  if (!idle) return;
  if (visible) breathe();
  else cancelAnimationFrame(animation);
}).observe(scene);

function blink() {
  for (const eye of eyes.children) {
    eye.firstElementChild.animate([
      { transform: 'scaleY(1)' },
      { transform: 'scaleY(.08)', offset: .38 },
      { transform: 'scaleY(.08)', offset: .52 },
      { transform: 'scaleY(1)' }
    ], {duration: 155, easing: 'ease-in-out'});
  }
}

function scheduleBlink(delay) {
  clearTimeout(blinkTimer);
  if (motion.matches || document.hidden) return;
  blinkTimer = setTimeout(() => {
    if (scene.getBoundingClientRect().bottom > 0) blink();
    scheduleBlink(3400 + Math.random() * 2100);
  }, delay);
}

function finishPull() {
  cancelAnimationFrame(animation);
  for (const eyeMotion of eyes.getAnimations({subtree: true})) eyeMotion.cancel();
  render(celebrate(1));
  flakes.setAttribute('opacity', 0);
  idle = !motion.matches && !document.hidden;
  if (idle && visible) breathe();
  scheduleBlink(3600);
}

function replayPull() {
  idle = false;
  flakes.setAttribute('opacity', 1);
  cancelAnimationFrame(animation);
  clearTimeout(blinkTimer);
  if (motion.matches || document.hidden) return finishPull();
  const start = performance.now();
  const blinkTimes = [.08, 3.235];
  function tick(now) {
    const elapsed = (now - start) / beat;
    if (elapsed < pulls) {
      const cycle = Math.floor(elapsed);
      render(pose(cycle, elapsed - cycle));
      if (blinkTimes.length && elapsed >= blinkTimes[0]) {
        blinkTimes.shift();
        blink();
      }
    } else if (elapsed < pulls + recovery) {
      render(pose(pulls - 1, 1 + elapsed - pulls));
    } else {
      const t = (elapsed - pulls - recovery) * beat / bounceDuration;
      if (t >= 1) return finishPull();
      render(celebrate(t));
    }
    animation = requestAnimationFrame(tick);
  }
  tick(start);
}
replay.addEventListener('click', replayPull);
motion.addEventListener('change', finishPull);
document.addEventListener('visibilitychange', finishPull);
if (scrollY < 8 && (!location.hash || location.hash === '#main')) replayPull();
else finishPull();