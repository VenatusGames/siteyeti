// Private directory data stays outside the client-readable login profile.
const fields=[
  ["contactEmail","Contact Email",254,"email"],
  ["phone","Phone Number",50,"tel"],
  ["role","Role or Title",100],
  ["preferred","Preferred Contact Method",16,"select"],
  ["website","Website",250],
  ["address","Address",320,"textarea"],
  ["details","Additional Details",300,"textarea"]
];
const methods=["Email","Phone","Text","Video Call","In Person"];
export function contactFields(contact,h){
  return '<fieldset class="client-info-fields"><legend>Contact Information</legend>'+
    '<small>Optional · Admins only. These details do not change login access or billing notifications.</small>'+
    fields.map(([key,label,max,type])=>{
      const value=h(contact?.[key]||"");
      const input=type==="select"?'<select name="preferred"><option value="">No preference</option>'+
        methods.map(m=>'<option'+(m===value?' selected':'')+'>'+m+'</option>').join("")+'</select>':
        type==="textarea"?'<textarea name="'+key+'" rows="2" maxlength="'+max+'">'+value+'</textarea>':
        '<input name="'+key+'" type="'+(type||"text")+'" maxlength="'+max+'" value="'+value+'">';
      return '<label'+(type==="textarea"||key==="website"?' class="wide"':'')+'>'+label+input+'</label>';
    }).join("")+'</fieldset>';
}
export function contactValues(values){
  const record={};
  for(const [key,,max] of fields){
    const val=values[key]?.trim();
    if(!val)continue;
    if(val.length>max)throw Error("Shorten the "+key+" field.");
    record[key]=val;
  }
  if(record.contactEmail&&!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(record.contactEmail))throw Error("Enter a valid contact email.");
  if(record.preferred&&!methods.includes(record.preferred))throw Error("Choose a contact method.");
  return record;
}
export const contactIndex=data=>new Map(data.clientContacts?.map(row=>[row.id,row]));
export const contactSearch=row=>fields.map(([key])=>row?.[key]).join(" ");
const shortLabels={contactEmail:"Email",phone:"Phone",role:"Role",preferred:"Preferred",details:"Details"};
export function contactSummary(row,h,compact=false){
  if(!row)return "";
  const content=fields.filter(([key])=>row[key]).map(([key,label])=>
    '<div class="detail-'+key+'"><dt>'+(compact?shortLabels[key]||label:label)+'</dt><dd>'+h(row[key])+'</dd></div>').join("");
  return content?'<dl class="contact-summary">'+content+'</dl>':"";
}
