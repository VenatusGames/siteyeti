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
  const tax = Math.round(taxable * Math.round(Number(doc.tax)*1000) / 100000);
  // Charge the first month now. Only line discounts repeat at renewal.
  const hasMonthly=doc.items.some(i=>i.billing==="monthly");
  const monthly=lines.reduce((n,line,i)=>n+(doc.items[i].billing==="monthly"?line.net:0),0);
  const renewal=monthly+Math.round(monthly*Math.round(Number(doc.tax)*1000)/100000);
  return {lines,subtotal,discount,tax,total:taxable+tax,hasMonthly,monthly,once:subtotal-monthly,renewal};
}
export {amounts,savings};
