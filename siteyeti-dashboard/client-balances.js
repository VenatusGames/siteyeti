import {businessDate,dayMs,payable} from "./functions/billing-core.js";
import {amounts} from "./amounts.js";

const total=row=>row.amount??amounts(row.invoice).total;

export function isOverdue(row,day=businessDate()){
  return payable(row)&&!!row.invoice.due&&row.invoice.due<day&&total(row)>0;
}

// One pass over issued invoices. Never match by name or combine currencies.
export function clientBalances(invoices,day=businessDate()){
  const byClient=new Map();
  for(const row of invoices){
    if(!row.clientId||!payable(row)||total(row)<=0)continue;
    const balance=byClient.get(row.clientId)??{unpaid:0,late:[],totals:new Map(),days:0};
    byClient.set(row.clientId,balance);
    balance.unpaid++;
    if(!isOverdue(row,day))continue;
    const {currency,due}=row.invoice;
    balance.late.push(row);
    balance.totals.set(currency,(balance.totals.get(currency)||0)+total(row));
    balance.days=Math.max(balance.days,(Date.parse(day)-Date.parse(due))/dayMs);
  }
  return byClient;
}
