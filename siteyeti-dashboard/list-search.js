import {proposalStatus,selected} from "./proposals.js";

const lists={
  Sites:["sites",".site-card","Search sites, domains or clients"],
  Proposals:["proposals",".proposal-card, .offer-tile","Search proposals, clients or services"],
  Contracts:["proposals",".contract-tile","Search contracts, proposals or services"],
  "Signed Documents":["proposals",".contract-tile","Search signed documents"],
  Invoices:["invoices",".invoice-tile","Search invoices, clients or services"],
  Clients:["clients",".profile-card","Search clients, contacts or sites"],
  Messages:["rooms","[data-chat]","Search conversations by client or email"],
  Billing:["bills",".recurring-bill","Search bills by client or service"]
};
const normalize=text=>text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
const contact=c=>c?[c.name,c.contact,c.email,c.username&&"@"+c.username].join(" "):"";

// Index displayed records only. Keep the current client identity alongside the
// name saved when the proposal or invoice was created.
export function searchIndex(section,data,portal=false){
  const clients=new Map(data.clients.map(c=>[c.id,contact(c)]));
  const sitesByClient=new Map();
  const prospects=new Set(section==="Clients"?data.prospects?.map(p=>p.id):[]);
  if(section==="Clients")for(const s of data.sites){
    if(!sitesByClient.has(s.clientId))sitesByClient.set(s.clientId,[]);
    sitesByClient.get(s.clientId).push(s.label,s.url);
  }
  const rows=data[lists[section][0]];
  const index=new Map();
  for(const [i,row] of rows.entries()){
    const owner=clients.get(section==="Billing"?row.client:row.clientId);
    let fields;
    if(section==="Sites")fields=[row.label,row.url,row.kind||"Site",row.companyOwned?"VGDev LLC":owner||"Unassigned"];
    if(section==="Clients")fields=[clients.get(row.id),prospects.has(row.id)?"potential client":"",...(sitesByClient.get(row.id)||[])];
    if(section==="Messages")fields=[owner,row.email,row.archivedName];
    if(section==="Billing")fields=[owner,row.name,row.description,row.cycle,row.currency];
    if(section==="Invoices"||section==="Proposals"||section==="Contracts"||section==="Signed Documents"){
      const proposal=section!=="Invoices";
      let doc=proposal?JSON.parse(row.snapshot):row.invoice;
      if((portal||section==="Contracts"||section==="Signed Documents")&&proposal&&["accepted","converted"].includes(row.state))doc=selected(doc,row.choices);
      const status=proposal?proposalStatus(row):row.state==="open"?"Unpaid":row.state;
      fields=[owner,doc.client,doc.email,doc.number,doc.proposalNumber,doc.currency,status,row.contract?.title,
        ...doc.items.flatMap(item=>[item.name,item.description])];
    }
    index.set(section==="Billing"?String(i):row.id,normalize(fields.join(" ")));
  }
  return index;
}

export function matchesQuery(query){
  const words=normalize(query).split(/\s+/);
  return text=>words.every(word=>word==="paid"?/\bpaid\b/.test(text):text.includes(word));
}

export function createListSearch(){
  const bar=document.querySelector("#list-search"),input=bar.querySelector("input");
  const clear=bar.querySelector("button"),count=bar.querySelector("small");
  const empty=document.querySelector("#list-empty"),content=document.querySelector("#content");
  const queries=new Map();
  let overdueOnly=false;
  function hide(){
    bar.hidden=empty.hidden=true;
    input.oninput=null;
  }
  function reset(){
    hide();
    queries.clear();
    overdueOnly=false;
    input.value=count.textContent="";
  }
  clear.onclick=()=>{input.value="";input.oninput();input.focus();};
  function bind(section,data,portal){
    if(!lists[section])return hide();
    const [,selector,placeholder]=lists[section];
    const index=searchIndex(section,data,portal);
    const rows=[...content.querySelectorAll(selector)].map(el=>({
      el,text:index.get(el.dataset.record??el.dataset.site??el.dataset.chat??el.dataset.index)||""
    }));
    bar.hidden=false;
    const overdue=section==="Clients"&&document.querySelector("#clients-overdue");
    if(overdue){
      const total=rows.filter(row=>row.el.querySelector(".balance-late")).length;
      if(!total)overdueOnly=false;
      overdue.hidden=!total;
      overdue.textContent="Overdue ("+total+")";
      overdue.onclick=()=>{overdueOnly=!overdueOnly;input.oninput();};
    }
    input.placeholder=section==="Proposals"?"Search proposals, contracts, clients or services":placeholder;
    input.setAttribute("aria-label",input.placeholder);
    if(input.value!==(queries.get(section)||""))input.value=queries.get(section)||"";
    input.oninput=()=>{
      const filtered=overdue&&overdueOnly;
      if(overdue)overdue.setAttribute("aria-pressed",String(overdueOnly));
      const active=!!input.value.trim()||filtered;
      queries.set(section,input.value);
      const match=matchesQuery(input.value);
      let visible=0;
      for(const {el,text} of rows){
        el.hidden=!!(filtered&&!el.querySelector(".balance-late"))||active&&!match(text);
        if(!el.hidden)visible++;
      }
      if(section==="Sites"){
        for(const group of content.querySelectorAll("[data-site-group]"))group.hidden=!group.querySelector(".site-card:not([hidden])");
      }
      if(section==="Proposals"){
        for(const group of content.children)group.hidden=active&&!group.querySelector(".offer-tile:not([hidden])");
      }
      if(section==="Clients"){
        for(const group of content.querySelectorAll("[data-client-group]"))group.hidden=!group.querySelector(".profile-card:not([hidden])");
        for(const panel of content.querySelectorAll(":scope > .panel"))panel.hidden=active;
      }
      clear.hidden=!input.value.trim();
      empty.hidden=!active||visible>0;
      count.textContent=active?visible+" of "+rows.length:rows.length+" "+(rows.length===1?"result":"results");
    };
    input.oninput();
  }
  return {bind,hide,reset};
}
