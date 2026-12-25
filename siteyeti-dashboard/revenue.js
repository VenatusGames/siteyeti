import {amounts} from "./amounts.js";
import {paymentState,payable} from "./functions/billing-core.js";

export const ranges=[["month","This Month"],["3","Last 3 Months"],["6","Last 6 Months"],["12","Last 12 Months"],["year","Year to Date"],["all","All Time"]];
const monthKey=date=>date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");
const tone=value=>value<0?"negative":value>0?"positive":"neutral";
const percentage=ratio=>(ratio*100).toLocaleString("en-US",{maximumFractionDigits:1})+"%";

// Both payment sources use integer cents. Match the invoice dashboard's local
// payment month and keep scheduled costs and unpaid invoices out of net income.
export function revenueReport(data,money,today,range,onlyClient){
  const [year,month]=today.split("-").map(Number);
  const count=range==="month"?1:range==="year"?month:range==="all"?12:Number(range);
  const months=Array.from({length:count},(_,i)=>{
    const d=new Date(year,month-count+i,1);
    return {key:monthKey(d),short:d.toLocaleString("en-US",{month:"short"}),
      label:d.toLocaleString("en-US",{month:"long",year:"numeric"}),revenue:0,cost:0,net:0};
  });
  const start=range==="all"?"":months[0].key;
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  const clients=new Map(),categories=new Map();
  const totals={revenue:0,cost:0,net:0};
  const invoices={paid:0,open:0,outstanding:0,overdue:0,pastDue:0,drafts:0};
  let collected=0,expenseCount=0,fees=0,refunds=0,reversals=0,taxCollected=0,disputed=0;
  const payments=[];
  function add(key,clientId,field,cents){
    const id=clientId||(field==="cost"?"overhead":"unlinked");
    const name=names.get(id)||(id==="overhead"?"VGDev LLC":id==="unlinked"?"Unlinked invoices":"Linked client");
    if(!clients.has(id))clients.set(id,{id,name,revenue:0,cost:0,net:0});
    for(const row of [totals,months.find(m=>m.key===key),clients.get(id)]){
      if(!row)continue;
      row[field]+=cents;
      row.net=row.revenue-row.cost;
    }
  }
  for(const x of data.invoices){
    if(onlyClient&&x.clientId!==onlyClient)continue;
    if(x.invoice.currency!==money)continue;
    const status=paymentState(x);
    if(status==="void")continue;
    if(x.state==="draft"){invoices.drafts++;continue;}
    if(x.state==="open"){
      if(!payable(x))continue;
      invoices.open++;
      invoices.outstanding+=x.amount;
      if(status!=="processing"&&x.invoice.due&&x.invoice.due<today){
        invoices.overdue++;
        invoices.pastDue+=x.amount;
      }
      continue;
    }
    if(x.state!=="paid"||!x.paidAt)continue;
    if(status==="disputed")disputed+=x.stripeDisputed??x.amount;
    const date=x.paidAt.toDate(),key=monthKey(date);
    if(key+"-"+String(date.getDate()).padStart(2,"0")>today)continue;
    const tax=x.planId&&Array.isArray(x.invoice.schedules)?x.invoice.schedules.reduce((n,s)=>n+s.tax,0):x.taxCents??amounts(x.invoice).tax;
    const refund=x.stripeRefunded??(status==="refunded"?x.amount:0);
    const adjustments=x.stripeAdjustments??(refund?[{kind:"refund",amount:refund}]:[]);
    // Apply the existing proportional tax split cumulatively to avoid
    // rounding the same cent twice when refunds span different months.
    let adjusted=0,allocated=0;
    for(const item of adjustments){
      const when=item.at?new Date(item.at*1000):x.stripeRefundDate?.toDate()||x.settlement?.changed?.toDate()||date;
      const month=monthKey(when);
      if(month+"-"+String(when.getDate()).padStart(2,"0")>today)continue;
      adjusted+=item.amount;
      const part=x.amount?Math.round(tax*adjusted/x.amount)-allocated:0;
      allocated+=part;
      if(month<start)continue;
      if(item.kind==="refund")refunds+=item.amount;
      else reversals+=item.amount;
      add(month,x.clientId,"revenue",part-item.amount);
      taxCollected-=part;
    }
    invoices.paid+=x.amount-adjusted;
    if(key<start)continue;
    payments.push(x);
    collected+=x.amount;
    taxCollected+=tax;
    add(key,x.clientId,"revenue",x.amount-tax);
  }
  // Reversing a recording error removes its fee. Actual refunds retain fees.
  const charged=new Map();
  for(const entry of [...(data.billingLog||[])].sort((a,b)=>(a.updated?.toMillis()||0)-(b.updated?.toMillis()||0))){
    if(entry.action==="open")charged.delete(entry.target);
    else if(entry.fee)charged.set(entry.target,entry);
  }
  for(const entry of charged.values()){
    if(onlyClient&&entry.clientId!==onlyClient)continue;
    if(entry.currency!==money||!entry.fee||!entry.updated)continue;
    const key=monthKey(entry.updated.toDate());
    if(key<start||key>today.slice(0,7))continue;
    add(key,entry.clientId,"cost",entry.fee);
    fees+=entry.fee;
    categories.set("Payment Processing",fees);
    expenseCount++;
  }
  for(const x of data.expenses){
    if(onlyClient&&x.clientId!==onlyClient)continue;
    if(!x.paid||x.currency!==money||x.date<start||x.date>today)continue;
    add(x.date.slice(0,7),x.clientId,"cost",x.cents);
    categories.set(x.category,(categories.get(x.category)||0)+x.cents);
    expenseCount++;
  }
  return {...totals,invoices,months,collected,expenseCount,fees,refunds,reversals,disputed,taxCollected,payments:payments.sort((a,b)=>b.paidAt.toMillis()-a.paidAt.toMillis()),
    categories:[...categories].sort((a,b)=>b[1]-a[1]),clients:[...clients.values()].sort((a,b)=>a.net-b.net)};
}

export function clientFinances(ctx,id){
  const {data,money,today,price,clientRange,currency,expenseError,btn}=ctx;
  const report=revenueReport(data,money,today(),clientRange,id);
  const {collected,refunds,reversals,cost,fees,net}=report;
  const adjustments=refunds+reversals;
  const period='<select id="client-range" aria-label="Client financial period">'+ranges.map(([key,name])=>
    '<option value="'+key+'" '+(key===clientRange?"selected":"")+'>'+(key==="all"?"Lifetime":name)+'</option>').join("")+'</select>';
  const amount=(label,value,detail,style="")=>'<div class="'+style+'"><small>'+label+'</small><strong>'+
    (value===null?"—":price(value,money))+'</strong><small>'+detail+'</small></div>';
  return '<section class="panel client-finances"><div class="split"><h2>Client Finances</h2><div class="tools">'+
    period+currency+(expenseError?"":btn("View Expenses","expense-client",id,"link"))+'</div></div>'+
    '<div class="client-totals" aria-live="polite">'+
    amount("Paid by Client",collected-adjustments,adjustments?price(collected,money)+" received less "+price(adjustments,money)+" refunded or reversed":"Includes tax")+
    amount("Client Costs",expenseError?null:cost,expenseError?"Expenses unavailable":price(cost-fees,money)+" paid expenses + "+price(fees,money)+" fees")+
    amount(expenseError||!net?"Net Result":net<0?"Net Loss":"Net Profit",expenseError?null:net,
      expenseError?"Reload to retry":"Revenue less costs, excluding tax",expenseError?"":tone(net))+
    '</div></section>';
}

function netMetric(net,price,label){
  const detail=net<0?price(-net)+" to break even":net>0?"After recorded expenses":"No profit or loss";
  return '<div class="metric net-metric '+tone(net)+'"><small>'+label+'</small><strong>'+price(net)+'</strong><small>'+detail+'</small></div>';
}

function monthlyChart({price,escapeText:h},report,view){
  const net=view.chart==="net",months=report.months;
  const high=Math.max(0,...months.map(m=>net?m.net:Math.max(m.revenue,m.cost)));
  const low=Math.min(0,...months.map(m=>net?m.net:m.revenue));
  const span=high-low||1;
  const baseline=100*(-low)/span;
  const bar=(v,cls)=>'<span class="chart-bar '+cls+'" style="height:'+100*Math.abs(v)/span+'%;bottom:'+(baseline+100*Math.min(0,v)/span)+'%"></span>';
  const selected=months.find(m=>m.key===view.month)||months.at(-1);
  const columns=months.map(m=>{
    const title=m.label+" · Revenue "+price(m.revenue)+" · Expenses "+price(m.cost)+" · Net "+price(m.net);
    return '<button class="chart-month" data-month="'+m.key+'" aria-label="'+h(title)+'" aria-pressed="'+(m===selected)+'">'+
      '<span class="column-bars">'+(net?bar(m.net,tone(m.net)):bar(m.revenue,"income")+bar(m.cost,"spend"))+'</span>'+
      '<span class="month-name">'+m.short[0]+'<span>'+m.short.slice(1)+'</span></span></button>';
  }).join("");
  const compact=n=>(n/100).toLocaleString("en-US",{notation:"compact",maximumFractionDigits:1});
  const toggle=(key,name)=>'<button data-action="report-chart" data-id="'+key+'" aria-pressed="'+(key===view.chart)+'">'+name+'</button>';
  return '<section class="panel month-report"><div class="split"><h2>Monthly Trends</h2><div class="finance-tabs chart-tabs">'+toggle("compare","Compare")+toggle("net","Profit / Loss")+'</div></div>'+
    '<div class="tools chart-key">'+(net?'<span class="income-key gain-key">Profit</span><span class="spend-key loss-key">Loss</span>':
      '<span class="income-key">Revenue</span><span class="spend-key">Expenses</span>')+
      (view.range==="all"?'<small>Last 12 Months</small>':"")+'</div>'+
    '<div class="chart-scroll"><div class="chart-area '+(months.length>7?"full-year":"")+'" style="--zero:'+baseline+'%">'+
      '<div class="chart-scale">'+(high&&baseline<90?'<span class="upper">'+compact(high)+'</span>':"")+
      '<span style="bottom:var(--zero)">0</span>'+(low&&baseline>10?'<span class="lower">'+compact(low)+'</span>':"")+'</div>'+
      '<div class="chart-columns">'+columns+'</div></div></div>'+
    '<div class="chart-readout" aria-live="polite">'+months.map(m=>'<div data-summary="'+m.key+'" '+(selected!==m?"hidden":"")+'>'+
      '<strong>'+m.label+'</strong><span>Revenue <b>'+price(m.revenue)+'</b></span><span>Expenses <b>'+price(m.cost)+'</b></span>'+
      '<span>Net <b class="'+tone(m.net)+'">'+price(m.net)+'</b></span></div>').join("")+'</div></section>';
}

export function bindMonthlyChart(container,view){
  const buttons=container.querySelectorAll("[data-month]");
  const scroll=container.querySelector(".chart-scroll");
  if(!scroll)return;
  for(const b of buttons){
    const select=()=>{
      view.month=b.dataset.month;
      for(const other of buttons)other.setAttribute("aria-pressed",String(other===b));
      for(const panel of container.querySelectorAll("[data-summary]"))panel.hidden=panel.dataset.summary!==view.month;
    };
    b.onclick=b.onfocus=select;
    b.onpointerenter=e=>{if(e.pointerType==="mouse")select();};
  }
}

function categoriesChart({price,escapeText:h},report){
  const colors=["#146fbd","#19a38c","#d88121","#815bbc","#da5368","#668194"];
  let stop=0;
  const slices=report.categories.map(([,cents],i)=>{
    const start=stop;
    stop+=100*cents/report.cost;
    return colors[i]+" "+start+"% "+stop+"%";
  });
  const ring='<div class="cost-ring" aria-hidden="true" style="background:'+(slices.length?'conic-gradient('+slices.join(",")+')':'var(--line)')+'"><div><small>Expenses</small><strong>'+price(report.cost)+'</strong></div></div>';
  return '<section class="panel category-report"><h2>Spending by Category</h2>'+ring+
    (report.categories.map(([name,cents],i)=>'<div class="cost-key"><i style="background:'+colors[i]+'"></i><span>'+h(name)+'</span><small>'+percentage(cents/report.cost)+'</small><b>'+price(cents)+'</b></div>').join("")||
      '<p>No recorded expenses in this period.</p>')+'</section>';
}

function financialMetrics({price,metric,expenseError},report,overview){
  const {revenue,cost,net,payments,expenseCount,invoices}=report;
  const result=overview?"Net Revenue · All Time":net<0?"Net Loss":net>0?"Net Profit":"Net Result";
  const netCard=expenseError?metric(result,"—","Expenses unavailable"):netMetric(net,price,result);
  const spending=expenseError?metric("Expenses","—","Reload to retry"):
    metric("Expenses",price(cost),expenseCount+" recorded payment"+(expenseCount===1?"":"s"),overview?"Expenses":null);
  const last=overview?metric("Outstanding",price(invoices.outstanding),
    invoices.open+" open · "+price(invoices.pastDue)+" overdue","Invoices"):
    metric("Net Margin",revenue&&!expenseError?percentage(net/revenue):"—",expenseError?"Expenses unavailable":revenue?"Net as a share of revenue":"No paid revenue");
  return '<div class="stats profit-stats">'+netCard+
    metric("Revenue",price(revenue),payments.length+" paid invoice"+(payments.length===1?"":"s")+" · Excl. tax")+
    spending+last+'</div>';
}

export function overviewMetrics(ctx,report){
  return financialMetrics(ctx,report,true);
}

function invoiceAnalytics({price},report,view){
  const {invoices:i,collected,revenue,payments}=report;
  const billed=i.paid+i.outstanding;
  const row=(label,value)=>'<div class="row">'+label+'<strong>'+value+'</strong></div>';
  const period=ranges.find(([id])=>id===view.range)[1];
  return '<div class="invoice-analytics"><section class="panel"><div class="split"><h2>Billing Analytics</h2><small>'+period+'</small></div>'+
    row("Gross Receipts incl. Tax",price(collected))+
    row("Average Payment",payments.length?price(collected/payments.length):"—")+
    row("Tax Collected",price(report.taxCollected))+
    row("Processing Fees",price(report.fees))+
    row("Refunds",price(report.refunds))+
    row("Bank Returns and Lost Disputes",price(report.reversals))+
    row("Net Receipts incl. Tax",price(collected-report.refunds-report.reversals))+
    row("Paid Invoices",payments.length)+'</section>'+
    '<section class="panel"><div class="split"><h2>Invoice Status</h2><small>All Time</small></div>'+
    row("Paid Share of Billed Amount",billed?percentage(i.paid/billed):"—")+
    row("Outstanding ("+i.open+")",price(i.outstanding))+
    row("Past Due ("+i.overdue+")",price(i.pastDue))+
    row("Under Dispute",price(report.disputed))+
    row("Drafts",i.drafts)+'</section></div>';
}

export function revenuePage(ctx,report,view){
  const {price,escapeText:h,btn,when,expenseError}=ctx;
  const {clients,payments}=report;
  return financialMetrics(ctx,report,false)+
    (expenseError?"":'<div class="report-grid">'+monthlyChart(ctx,report,view)+categoriesChart(ctx,report)+'</div>')+
    invoiceAnalytics(ctx,report,view)+
    (expenseError?"":'<section class="panel client-report"><h2>Net by Client</h2>'+
    (clients.length?'<div class="client-numbers column-labels"><span>Client</span><span>Revenue</span><span>Expenses</span><span>Net</span></div>'+
      clients.map(row=>'<div class="client-numbers">'+(row.id==="unlinked"?'<strong>'+h(row.name)+'</strong>':btn(row.name,"expense-client",row.id,"link"))+
      '<span>'+price(row.revenue)+'</span><span>'+price(row.cost)+'</span><strong class="'+tone(row.net)+'">'+price(row.net)+'</strong></div>').join("")+
      '<small>VGDev LLC expenses appear separately. Select a name to see assigned expenses.</small>':"<p>No payments in this period.</p>")+'</section>')+
    '<section class="panel"><h2>Invoice Payments</h2>'+
    (payments.map(x=>'<div class="row"><div>'+h(x.invoice.client)+' · '+h(x.invoice.number)+'<small>'+when(x.paidAt)+'</small></div><strong>'+price(x.amount)+'</strong></div>').join("")||
      '<p>No invoice payments in this period.</p>')+'</section>';
}
