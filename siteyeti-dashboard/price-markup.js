// Only formatted currency amounts go into this markup. Keep the period suffix
// beside the current amount when displaying recurring prices on cards.
export function priceMarkup(money,current,original,suffix=""){
  const now=money(current)+suffix;
  if(!(original>current))return now;
  return pricePair(money(original),now);
}

export function paidPriceMarkup(money,paid,original){
  const value=money(paid);
  return original>paid?'<span class="paid-price">'+value+'</span>':value;
}

export function freePriceMarkup(money,original){
  return original>0?pricePair(money(original),"Free"):'<span class="free-price">Free</span>';
}

export function linePriceMarkup(money,line,free,suffix=""){
  return free?freePriceMarkup(money,line.original):priceMarkup(money,line.net,line.gross,suffix);
}

function pricePair(before,now){
  return '<span class="price-pair"><del aria-label="Original price '+before+'">'+before+
    '</del> <ins aria-label="Discounted price '+now+'">'+now+'</ins></span>';
}
