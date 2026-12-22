import { readFileSync } from 'node:fs';
import original from './notices.mjs';

const template = readFileSync(new URL('./home.html', import.meta.url), 'utf8');
export const names = {"index":"Homepage","services":"Services","recycling-guidelines":"Recycling guidelines","health-and-safety":"Health and safety","careers":"Careers"};
export const fields = {
  "index": {
    "Pickup heading": {
      "type": "heading",
      "value": "Pickup Updates"
    },
    "Pickup summary": {
      "type": "text",
      "value": "Check for schedule changes due to holidays, weather or closures."
    },
    "Dumpster heading": {
      "type": "heading",
      "value": "Dumpster Services"
    },
    "Dumpster summary": {
      "type": "text",
      "value": "Pre-holiday cleanout? We can deliver most dumpsters with one day’s notice."
    },
    "Careers heading": {
      "type": "heading",
      "value": "Join Our Team"
    },
    "Careers summary": {
      "type": "text",
      "value": "Looking for work in Upper Bucks County? See our current job openings."
    },
    "Family heading": {
      "type": "heading",
      "value": "From our family to yours"
    },
    "Family message": {
      "type": "text",
      "value": "At DelGuerico’s Wrecking & Salvage, Inc., our family and staff work every day to give you the finest service in the industry."
    }
  },
  "services": {
    "Trash heading": {
      "type": "heading",
      "value": "Trash collection"
    },
    "Trash description": {
      "type": "text",
      "value": "Call to set up residential or commercial trash service. Have your pickup address handy so we can check your route."
    },
    "Dumpster heading": {
      "type": "heading",
      "value": "Dumpster service"
    },
    "Dumpster description": {
      "type": "text",
      "value": "Schedule a dumpster for a residential or commercial cleanout. We can deliver most dumpsters with one day’s notice."
    },
    "County flyer heading": {
      "type": "heading",
      "value": "Household hazardous waste"
    },
    "County flyer details": {
      "type": "text",
      "value": "See Bucks County’s 2026 collection dates, locations and accepted materials."
    },
    "Bulk pickup heading": {
      "type": "heading",
      "value": "Scheduling a bulk pickup?"
    },
    "Bulk pickup instructions": {
      "type": "text",
      "value": "Call 610-346-9500 or email tldel@yahoo.com first. Wrap or bag all fabric-covered items."
    },
    "County flyer URL": {
      "type": "url",
      "value": "https://www.buckscounty.gov/DocumentCenter/View/2799/2026-Bucks-County-Household-Hazardous-Waste-Collection-Events-Flyer"
    },
    "Additional services": {
      "type": "optional",
      "value": ""
    }
  },
  "health-and-safety": {
    "Animal waste heading": {
      "type": "heading",
      "value": "Bag small animal waste"
    },
    "Animal waste guidelines": {
      "type": "text",
      "value": "Seal litter, bedding, droppings and any other small animal waste in a bag before placing it in your cart or can. Loose waste puts the health of our collection crews at risk."
    },
    "Animal waste date": {
      "type": "date",
      "value": "2024-11-21"
    },
    "Bulk items heading": {
      "type": "heading",
      "value": "Wrap upholstered items"
    },
    "Bulk item guidelines": {
      "type": "text",
      "value": "Bag or wrap all fabric-covered bulk items, including mattresses, box springs, sofas, loveseats and chairs. To schedule a bulk pickup, call 610-346-9500 or email tldel@yahoo.com."
    },
    "Bulk items date": {
      "type": "date",
      "value": "2023-07-13"
    },
    "Pickup day heading": {
      "type": "heading",
      "value": "On pickup day"
    },
    "Pickup day instructions": {
      "type": "text",
      "value": "Clear a path to carts, cans, dumpsters and bags. Keep containers free of snow and ice."
    }
  },
  "recycling-guidelines": {
    "Recycling heading": {
      "type": "heading",
      "value": "Single-stream recycling"
    },
    "Collection instructions": {
      "type": "text",
      "value": "Put all accepted materials together, loose in your recycling container."
    },
    "Restrictions": {
      "type": "text",
      "value": "Keep trash out. Never bag your recycling. Crews may leave materials behind if these guidelines are not followed."
    },
    "Materials heading": {
      "type": "heading",
      "value": "Accepted materials"
    },
    "Accepted materials": {
      "type": "list",
      "value": "\n      Glass bottles\nTin and aluminum\nPourable plastic containers\nCardboard\nMixed paper\nNewspapers and magazines\n    "
    },
    "Help heading": {
      "type": "heading",
      "value": "Unsure about an item?"
    },
    "Help message": {
      "type": "text",
      "value": "Contact our office before putting it out for collection."
    }
  },
  "careers": {
    "Careers heading": {
      "type": "heading",
      "value": "Join our team"
    },
    "Hiring introduction": {
      "type": "text",
      "value": "We’re hiring in Springfield Township, Upper Bucks County. Call 610-346-9500 for more information or to complete a phone application."
    },
    "Loader title": {
      "type": "heading",
      "value": "Trash & recycling loaders"
    },
    "Loader description": {
      "type": "text",
      "value": "Load trash and recycling trucks. We’re looking for people who arrive on time every day and are ready for hard work. Experience is preferred."
    },
    "Loader application": {
      "type": "text",
      "value": "Apply by phone or email tldel@yahoo.com with “Loader position” in the subject line."
    },
    "Driver title": {
      "type": "heading",
      "value": "CDL drivers"
    },
    "Driver description": {
      "type": "text",
      "value": "Drive trash, recycling and roll-off trucks. Applicants must meet all of these requirements."
    },
    "Driver requirements": {
      "type": "list",
      "value": "Have a clean driving record.\nArrive on time every day.\nPass a physical and a driving test.\nPass pre-employment and random drug and alcohol tests."
    }
  }
};
export const seed = {
  notices: original.map(([date,title,...body],i)=>({id:'original-'+i,date,title,body:body.join('\n\n'),featured:false})),
  pages: Object.fromEntries(Object.entries(fields).map(([page,items])=>[page,
    Object.fromEntries(Object.entries(items).map(([k,v])=>[k,v.value]))]))
};

const escape = str => str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const dateFormat = new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
export function render({notices, pages}) {
const html = {};
const home = template;
const portal = home.match(/class="button pay"[^>]*href="([^"]+)"/)[1];
const arrow = '<svg aria-hidden="true"><use href="#arrow"/></svg>';
const phone = '<a href="tel:+16103469500">610-346-9500</a>';
const email = '<a href="mailto:tldel@yahoo.com">tldel@yahoo.com</a>';
const call = '<a class="button" href="tel:+16103469500"><svg aria-hidden="true"><use href="#phone"/></svg>Call 610-346-9500</a>';
const flyer = escape(pages.services['County flyer URL']);
const art = name => '<div class="illustration '+name+'" aria-hidden="true"></div>';
const link = (href,label) => '<a class="text-link" href="'+href+'">'+label+arrow+'</a>';

function fill(markup) {
  return markup.replace(/{{([^}]+)}}/g, (_, token) => {
    if (token === 'featured') {
      const top = notices.find(n=>n.featured);
      return top ? '<a class="alert-strip" href="notifications.html#notice-'+top.id+'"><strong>Service alert</strong> '+escape(top.title)+' '+arrow+'</a>' : '';
    }
    const [page,key] = token.split('.');
    const text = pages[page][key];
    switch(fields[page][key].type) {
      case 'list': return text.split('\n').filter(Boolean).map(line=>'<li>'+escape(line)+'</li>').join('');
      case 'date': return '<time datetime="'+text+'">'+dateFormat.format(new Date(text))+'</time>';
      case 'optional': return text ? '<section class="wrap strip"><div><h2>Additional services</h2><p>'+escape(text).replaceAll('\n','<br>')+'</p></div>'+call+'</section>' : '';
      default: {
        const copy = escape(text).replaceAll('\n','<br>').replaceAll('610-346-9500',phone).replaceAll('tldel@yahoo.com',email);
        return key==='Restrictions' ? '<strong>'+copy+'</strong>' : copy;
      }
    }
  });
}
html['index.html'] = fill(home);
function page(slug,title,description,body) {
  const file = slug + '.html';
  const before = home.slice(0,home.indexOf('<section class="wrap highlights"'))
    .replace(/<title>.*?<\/title>/,'<title>'+title+' | DelGuerico’s Wrecking &amp; Salvage, Inc.</title>')
    .replace(/<meta name="description".*?>/,'<meta name="description" content="'+description+'">')
    .replace('<body id="home">','<body class="inside" id="home">')
    .replaceAll('href="#home"', 'href="index.html"')
    .replace(' aria-current="page"', '')
    .replace('href="'+file+'"','href="'+file+'" aria-current="page"')
    .replace('aria-label="DelGuerico’s in Riegelsville, Pennsylvania"','aria-labelledby="page-title"')
    .replace(/<div class="message">[\s\S]*?<div class="truck"/,
      '<div class="message"><h1 id="page-title">'+title+'</h1></div>\n        <div class="truck"');
  const after = home.slice(home.indexOf('</main>')).replace('class="brand" href="#home"','class="brand" href="index.html"');
  html[file] = fill(before.replace('{{featured}}','')) + (fields[slug] ? fill(body.trim()) : body.trim()) + '\n  ' + after;
}

page('services','Our Services','Residential and commercial trash collection and dumpster service in Upper Bucks County.',`
<section class="wrap pair">
  <div class="feature">
    ${art('cart')}
    <div><h2>{{services.Trash heading}}</h2>
      <p>{{services.Trash description}}</p>
      ${link('contact-us.html','Request Trash Service')}
    </div>
  </div>
  <div class="feature">
    ${art('dumpster')}
    <div><h2>{{services.Dumpster heading}}</h2>
      <p>{{services.Dumpster description}}</p>
      ${link('tel:+16103469500','Call to Schedule')}
    </div>
  </div>
</section>
<section class="band">
  <div class="wrap strip">
    <div><h2>{{services.County flyer heading}}</h2>
      <p>{{services.County flyer details}}</p></div>
    <a class="button" href="${flyer}">View County Flyer (PDF) ${arrow}</a>
  </div>
</section>
<section class="wrap strip">
  <div><h2>{{services.Bulk pickup heading}}</h2><p>{{services.Bulk pickup instructions}}</p></div>
  ${link('health-and-safety.html','Health and Safety')}
</section>
{{services.Additional services}}`);

page('health-and-safety','Health and Safety','Prepare small animal waste and fabric-covered bulk items for safe collection.',`
<section class="wrap pair">
  <div class="feature">
    ${art('bag')}
    <div><h2>{{health-and-safety.Animal waste heading}}</h2>
      <p>{{health-and-safety.Animal waste guidelines}}</p>
      {{health-and-safety.Animal waste date}}
    </div>
  </div>
  <div class="feature">
    ${art('cart')}
    <div><h2>{{health-and-safety.Bulk items heading}}</h2>
      <p>{{health-and-safety.Bulk item guidelines}}</p>
      {{health-and-safety.Bulk items date}}
    </div>
  </div>
</section>
<section class="band"><div class="wrap strip">
  <div><h2>{{health-and-safety.Pickup day heading}}</h2><p>{{health-and-safety.Pickup day instructions}}</p></div>
  ${link('notifications.html','Check Pickup Updates')}
</div></section>`);

page('recycling-guidelines','Recycling Guidelines','Accepted materials and instructions for single-stream recycling pickup.',`
<section class="wrap guide">
  <div class="feature">
    ${art('recycle')}
    <div><h2>{{recycling-guidelines.Recycling heading}}</h2>
      <p>{{recycling-guidelines.Collection instructions}}</p>
      <p>{{recycling-guidelines.Restrictions}}</p>
    </div>
  </div>
  <div><h2>{{recycling-guidelines.Materials heading}}</h2>
    <ul class="checklist">{{recycling-guidelines.Accepted materials}}</ul>
  </div>
</section>
<section class="band"><div class="wrap strip">
  <div><h2>{{recycling-guidelines.Help heading}}</h2><p>{{recycling-guidelines.Help message}}</p></div>
  ${call}
</div></section>`);

page('careers','Careers','Apply for loader and CDL driver positions in Springfield Township, Upper Bucks County.',`
<section class="wrap careers">
  <div class="feature">
    ${art('hat')}
    <div><h2>{{careers.Careers heading}}</h2><p>{{careers.Hiring introduction}}</p></div>
  </div>
  <div class="pair">
    <div><h2>{{careers.Loader title}}</h2>
      <p>{{careers.Loader description}}</p>
      <p>{{careers.Loader application}}</p>
      ${link('mailto:tldel@yahoo.com?subject=Loader%20position','Email About This Job')}
    </div>
    <div><h2>{{careers.Driver title}}</h2>
      <p>{{careers.Driver description}}</p>
      <ul>{{careers.Driver requirements}}</ul>
      ${link('tel:+16103469500','Apply by Phone')}
    </div>
  </div>
</section>`);

page('payment','Payment Information','What to have ready to pay your DelGuerico’s bill online.',`
<section class="wrap bill">
  <svg aria-hidden="true"><use href="#card"/></svg>
  <h2>Pay your bill online</h2>
  <p>Enter your <strong>six-digit customer account number</strong> in the payment portal.</p>
  <p>We accept Visa, Mastercard, American Express and Discover.</p>
  <a class="button" href="${portal}">Make a Payment ${arrow}</a>
  <p>Questions about your account? Call ${phone}.</p>
</section>`);

page('contact-us','Contact Us','Contact DelGuerico’s in Riegelsville, PA by phone or email about your waste collection or dumpster service.',`
<section class="wrap contact">
  <div>
    <h2>Riegelsville office</h2>
    <address>2895 Grouse Lane, Suite 100<br>Riegelsville, PA 18077</address>
    <p>${email}</p>
    ${call}
    <p>${link('https://www.google.com/maps/search/?api=1&amp;query=2895+Grouse+Lane+Suite+100+Riegelsville+PA+18077','Get Directions')}</p>
  </div>
  <div>
    <h2>Send a message</h2>
    <p>Prepare an email below or <a href="https://www.delguericos.com/contact-us">use our existing web form</a>.</p>
    <form id="contact-form" action="mailto:tldel@yahoo.com" method="post" enctype="text/plain">
      <label>First and last name<input required name="Name" autocomplete="name"></label>
      <label>Email address<input required name="Email" type="email" autocomplete="email"></label>
      <label>Phone<input name="Phone" type="tel" autocomplete="tel"></label>
      <label>Service address<input name="Address" autocomplete="street-address"></label>
      <label class="full">Message<textarea name="Message" rows="5" maxlength="1400" required></textarea></label>
      <div class="full"><button class="button" type="submit">Open Email App ${arrow}</button></div>
      <p class="full" role="status">Review and send the message in your email app.</p>
    </form>
  </div>
</section>`);

const years = [...new Set(notices.map(({date})=>date.slice(0,4)))];
const entries = notices.map(({id,date,title,body},i) => `
  <details id="notice-${id}" class="notice"${i===0?' open':''}>
    <summary><time datetime="${date}">${dateFormat.format(new Date(date))}</time><span>${escape(title)}</span></summary>
    <div>${body.split(/\n+/).map(p=>'<p>'+escape(p).replaceAll('610-346-9500',phone).replaceAll('tldel@yahoo.com',email)+'</p>').join('')}</div>
  </details>`).join('');
page('notifications','Notifications','Search pickup schedules, weather alerts, holiday changes and company announcements.',`
<section class="wrap archive">
  <div class="tools">
    ${art('calendar')}
    <div><h2>Pickup &amp; service updates</h2>
    <p>Find holiday schedules, weather delays and company news.</p></div>
    <label>Search notices<input type="search" placeholder="Holiday, snow, Friday…" id="search"></label>
    <label>Year<select id="year"><option value="">All years</option>${years.map(y=>'<option>'+y+'</option>').join('')}</select></label>
  </div>
  <div class="results"><span role="status" id="count">${notices.length} notices</span><button id="clear" hidden>Clear filters</button></div>
  ${entries}
</section>`);
return html;
}
