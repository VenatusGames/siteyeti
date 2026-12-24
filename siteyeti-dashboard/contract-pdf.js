import pdfMake from "pdfmake/build/pdfmake.js";
import fonts from "pdfmake/build/vfs_fonts.js";

const ink="#123248",muted="#506d83",blue="#0b639f",green="#096947";

// Render the same local mountain artwork and wordmark used on the proposal.
// Only the artwork is rasterized. The agreement remains searchable text.
async function banner(){
  const canvas=document.createElement("canvas");
  canvas.width=1836;canvas.height=318;
  const pen=canvas.getContext("2d");
  const [hills,logo]=await Promise.all(["alpine","siteyeti"].map(async name=>{
    const img=new Image();
    img.src="assets/"+name+".svg";
    await img.decode();
    return img;
  }));
  pen.drawImage(hills,0,0,1836,318);
  pen.drawImage(logo,1110,32,624,208);
  return canvas.toDataURL("image/png");
}

function band(text){
  return {table:{widths:["*"],body:[[{text,fillColor:"#eaf6ff",color:blue,bold:true,margin:[7,5]}]]},
    layout:"noBorders",margin:[0,8,0,9]};
}
function signatures(marks){
  const cells=marks.map(s=>({fillColor:"#f1faf6",margin:[10,7],stack:[
    {text:s.label,bold:true},
    {text:"Signed  ·  "+s.when,color:green,fontSize:9},
    s.image?{image:s.image,fit:[150,45],margin:[0,3,0,0]}:{text:s.name,italics:true,fontSize:16,margin:[0,4,0,0]}
  ]}));
  return {unbreakable:true,margin:[0,6,0,6],table:{widths:cells.map(()=>"*"),body:[cells]},layout:"noBorders"};
}

function layout(d,background){
  const field=(label,value)=>({stack:[{text:label,style:"label"},{text:value,bold:true,fontSize:11}]});
  const hero=title=>[
    {image:"banner",width:612,relativePosition:{x:-44,y:-48},...(title==="Contract"?{pageBreak:"before"}:{})},
    {text:title,fontSize:28,bold:true,lineHeight:1,margin:[0,-20,0,0]},
    {text:d.number,color:blue,bold:true,margin:[0,0,0,43]}
  ];
  const parties=()=>({columns:[field("CLIENT",d.client),field("PROVIDER","VGDev LLC (siteYeti)"),field("FULLY SIGNED",d.date)],columnGap:14,margin:[0,0,0,6]});
  return {
    info:{title:d.title+" · "+d.number,author:"VGDev LLC (siteYeti)"},
    pageSize:"LETTER",pageMargins:[44,48,44,52],
    defaultStyle:{font:"Roboto",fontSize:10,lineHeight:1.27,color:ink},
    styles:{label:{fontSize:8,color:muted,characterSpacing:0.8,bold:true,margin:[0,0,0,3]}},
    images:{banner:background},
    footer:(page,pages)=>({margin:[44,14],fontSize:9,color:muted,columns:[
      {text:"VGDev LLC  ·  siteyeti.dev"},{text:page+" / "+pages,alignment:"right"}]}),
    content:[
      ...hero("Proposal"),
      {columns:[field("PREPARED FOR",[d.client,d.contact].filter(Boolean).join("\n")),field("PREPARED BY",d.sender||"VGDev LLC (siteYeti)"),
        field("ISSUE DATE",d.issue||"—")],columnGap:14,margin:[0,0,0,6]},
      band("Proposal decisions  ·  "+d.currency),
      ...d.decisions.flatMap(item=>[
        {columns:[{text:item.name,bold:true,fontSize:11},{width:"auto",text:[
          ...(item.original?[{text:item.original,decoration:"lineThrough",color:muted},"   "]:[]),
          {text:item.amount,bold:true,color:item.original?green:ink}
        ]}],columnGap:12,margin:[0,5,0,2]},
        ...(item.description?[{text:item.description,margin:[0,0,0,3]}]:[]),
        {text:[{text:item.approved?"Approved":"Declined · Excluded from total",color:item.approved?green:"#a13b2d",bold:true},
          "  ·  "+item.detail+(item.saving?"  ·  "+item.saving:"")],fontSize:9,color:muted,margin:[0,0,0,10]}
      ]),
      ...d.totals.map(([label,value,total])=>({columns:[{text:label},{width:"auto",bold:true,text:total&&d.originalTotal?
        [{text:d.originalTotal,decoration:"lineThrough",color:muted,fontSize:10},"   ",{text:value,color:green}]:value}],
        fontSize:total?13:10,bold:!!total,color:total?blue:ink,margin:[0,4,0,4]})),
      ...(d.renewalNote?[{text:d.renewalNote,fontSize:9,color:muted,margin:[0,0,0,8]}]:[]),
      ...(d.notes?[band("Notes & terms"),{text:d.notes,margin:[0,0,0,8]}]:[]),
      signatures([d.creator,d.approval].filter(Boolean)),
      ...hero("Contract"),
      {text:d.title,fontSize:18,bold:true,margin:[0,0,0,12]},
      parties(),band("Agreement"),
      ...d.paragraphs.flatMap(part=>[
        ...(part.heading?[{text:part.heading,fontSize:11.5,bold:true,headlineLevel:1,margin:[0,3,0,3]}]:[]),
        {text:part.body,margin:[0,0,0,8]}
      ]),
      signatures(d.signatures)
    ],
    pageBreakBefore:(node,following)=>node.headlineLevel===1&&!following.length
  };
}

export async function receiptPDF(d,stillAllowed){
  const content=[
    {image:await banner(),width:612,relativePosition:{x:-44,y:-48}},
    {text:"Payment receipt",fontSize:25,bold:true,margin:[0,-20,0,0]},
    {text:d.number,bold:true,color:blue,margin:[0,2,0,50]},
    {text:"VGDev LLC (siteYeti)",bold:true,fontSize:15},
    {text:"vgdevmail@gmail.com",color:muted,margin:[0,3,0,16]},
    band("Received from"),{text:d.client,margin:[0,0,0,10]},
    band("Invoice items"),...d.names.map(text=>({text,margin:[0,2]})),
    band("Payment details"),
    ...[["Received",d.date],["Method",d.method],["Invoice status",d.status],["Original payment",d.amount+" "+d.currency]]
      .map(([key,value])=>({columns:[{text:key},{text:value,bold:true,alignment:"right"}],margin:[0,5]}))
  ];
  return savePDF({pageSize:"LETTER",pageMargins:[44,48,44,52],defaultStyle:{font:"Roboto",fontSize:12,color:ink},content},"receipt",d.number,stillAllowed);
}
export async function downloadPDF(d,stillAllowed){
  return savePDF(layout(d,await banner()),"contract",d.number,stillAllowed);
}
async function savePDF(definition,kind,number,stillAllowed){
  const pdf=pdfMake.createPdf(definition,undefined,undefined,fonts);
  const blob=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("PDF generation timed out.")),60000);
    pdf.getBlob(result=>{clearTimeout(timer);resolve(result);});
  });
  if(!stillAllowed())return;
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);
  link.download="siteYeti-"+kind+"-"+number.replace(/[^a-zA-Z0-9_-]/g,"-")+".pdf";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
