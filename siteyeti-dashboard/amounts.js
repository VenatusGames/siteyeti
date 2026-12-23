export const frequencies=[
  {key:"once",label:"One-time"},
  {key:"monthly",label:"Monthly",first:"First month",unit:"mo"},
  {key:"quarterly",label:"Quarterly",first:"First quarter",unit:"quarter"},
  {key:"annual",label:"Annually",first:"First year",unit:"year"}
];
export const frequencyLabel=key=>({weekly:"Weekly",semiannual:"Every 6 months"}[key]||frequencies.find(f=>f.key===key)?.label||"One-time");
export const billingOptions=frequencies.map(f=>'<option value="'+f.key+'">'+f.label+'</option>').join("");

// Discounts are rounded to cents and can never exceed their price.
function savings(base, discount) {
  if (!discount || base <= 0) return 0;
  const units = Math.round(discount.value * 100);
  const cents = discount.type === "fixed" ? units : Math.round(base * units / 10000);
  return Math.max(0, Math.min(base, cents));
}
function amounts(doc) {
  const lines = doc.items.map(item => {
    // Free items keep their list price for display only, outside all billable amounts.
    const original = Math.round(Math.round(Number(item.rate||0)*100) * Math.round(Number(item.qty)*1000) / 1000);
    const gross = item.free ? 0 : original;
    const saved = savings(gross, item.discount);
    return {original, gross, saved, net:gross-saved};
  });
  const subtotal = lines.reduce((sum,line) => sum+line.net,0);
  const originalSubtotal = lines.reduce((sum,line) => sum+line.gross,0);
  const discount = savings(subtotal,doc.discount);
  const taxable = subtotal - discount;
  const taxFor=net=>Math.round(net * Math.round(Number(doc.tax||0)*1000) / 100000);
  const tax=taxFor(taxable);
  // The initial bill includes one period of each recurring service.
  // Each renewal keeps item discounts and tax, but no document discount.
  const groups=new Map();
  doc.items.forEach((item,i)=>{
    const group=groups.get(item.billing)||{net:0,gross:0};
    group.net+=lines[i].net;
    group.gross+=lines[i].gross;
    groups.set(item.billing,group);
  });
  const cycles=frequencies.filter(f=>f.first&&groups.has(f.key)).map(f=>{
    const {net,gross}=groups.get(f.key);
    return {...f,net,gross,renewal:net+taxFor(net),originalRenewal:gross+taxFor(gross)};
  });
  const once=subtotal-cycles.reduce((sum,c)=>sum+c.net,0);
  const originalOnce=originalSubtotal-cycles.reduce((sum,c)=>sum+c.gross,0);
  const originalTotal=originalSubtotal+taxFor(originalSubtotal);
  return {lines,subtotal,discount,tax,total:taxable+tax,once,cycles,originalSubtotal,originalOnce,originalTotal};
}
export {amounts,savings};
