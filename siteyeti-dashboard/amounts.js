export const frequencies=[
  {key:"once",label:"One-time"},
  {key:"monthly",label:"Monthly",first:"First month",unit:"mo"},
  {key:"quarterly",label:"Quarterly",first:"First quarter",unit:"quarter"},
  {key:"annual",label:"Annually",first:"First year",unit:"year"}
];
export const frequencyLabel=key=>frequencies.find(f=>f.key===key)?.label||"One-time";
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
    const gross = item.free ? 0 : Math.round(Math.round(Number(item.rate)*100) * Math.round(Number(item.qty)*1000) / 1000);
    const saved = savings(gross, item.discount);
    return {gross, saved, net:gross-saved};
  });
  const subtotal = lines.reduce((sum,line) => sum+line.net,0);
  const discount = savings(subtotal,doc.discount);
  const taxable = subtotal - discount;
  const taxFor=net=>Math.round(net * Math.round(Number(doc.tax||0)*1000) / 100000);
  const tax=taxFor(taxable);
  // The initial bill includes one period of each recurring service.
  // Each renewal keeps item discounts and tax, but no document discount.
  const groups=new Map();
  doc.items.forEach((item,i)=>groups.set(item.billing,(groups.get(item.billing)||0)+lines[i].net));
  const cycles=frequencies.filter(f=>f.first&&groups.has(f.key)).map(f=>{
    const net=groups.get(f.key);
    return {...f,net,renewal:net+taxFor(net)};
  });
  const once=subtotal-cycles.reduce((sum,c)=>sum+c.net,0);
  return {lines,subtotal,discount,tax,total:taxable+tax,once,cycles};
}
export {amounts,savings};
