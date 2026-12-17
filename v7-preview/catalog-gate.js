// Catalog gate for normalized quote-sheet rows. It does not import or write records.
const keyOf=value=>String(value??"").trim().toUpperCase();
const text=value=>String(value??"").trim();
const validKey=key=>/^[A-Z0-9][A-Z0-9._/() -]{2,79}$/.test(key);
const positive=value=>typeof value==="number"&&Number.isSafeInteger(value)&&value>0;
const pending=value=>/tạm|chưa|dự kiến/i.test(value);
function packInfo(raw,unit,approved){
 const label=text(raw);
 if(!label)return {state:"MISSING",pieces:null};
 if(pending(label))return {state:"TEMPORARY",pieces:null};
 const patterns={OUTER:/^(\d+|\d{1,3}(?:\.\d{3})+)\s*cái\s*\/\s*(thùng|bao)$/i,SLEEVE:/^(\d+|\d{1,3}(?:\.\d{3})+)\s*cái\s*\/\s*(cây)$/i};
 const match=label.normalize("NFC").match(patterns[unit]);
 if(!match)return {state:"UNSUPPORTED_FORMAT",pieces:null};
 const pieces=Number(match[1].replaceAll(".",""));
 if(!positive(pieces))return {state:"INVALID",pieces:null};
 if(approved!==true)return {state:"UNCONFIRMED",pieces:null};
 return {state:"CONFIRMED",pieces,kind:match[2].toLowerCase()};
}
function priceInfo(value,approved){
 if(value==null||value==="")return {state:"MISSING",vnd:null};
 if(!positive(value))return {state:"INVALID",vnd:null};
 return approved===true?{state:"APPROVED",vnd:value}:{state:"UNAPPROVED",vnd:null};
}
export function buildCatalogGate(sourceRows,{signedOffBySku=new Map()}={}){
 if(!Array.isArray(sourceRows)||sourceRows.length>5000||!(signedOffBySku instanceof Map))throw new TypeError("Dữ liệu danh mục chưa đúng cấu trúc");
 const occurrences=new Map();
 for(const row of sourceRows){const sku=keyOf(row?.sku); if(validKey(sku))occurrences.set(sku,(occurrences.get(sku)??0)+1);}
 return sourceRows.map(row=>{
  const sku=keyOf(row?.sku),name=text(row?.name),errors=[];
  if(!validKey(sku))errors.push("INVALID_SKU");
  if((occurrences.get(sku)??0)>1)errors.push("DUPLICATE_SKU");
  if(!name)errors.push("MISSING_NAME");
  const approval=errors.length?{}:(signedOffBySku.get(sku)??{});
  const outer=packInfo(row?.outerPack,"OUTER",approval.outerPack===text(row?.outerPack));
  const sleeve=packInfo(row?.sleevePack,"SLEEVE",approval.sleevePack===text(row?.sleevePack));
  if(outer.pieces!==null&&sleeve.pieces!==null&&outer.pieces%sleeve.pieces!==0){sleeve.state="PACK_MISMATCH";sleeve.pieces=null;}
  const price=(field)=>priceInfo(row?.[field],positive(row?.[field])&&approval[field]===row[field]);
  const prices={standard:price("standardPriceVnd"),bulk:price("bulkPriceVnd"),sleeve:price("sleevePriceVnd")};
  if(outer.pieces===null)for(const field of ["standard","bulk"])if(prices[field].state==="APPROVED")prices[field]={state:"PACK_NOT_CONFIRMED",vnd:null};
  if(sleeve.pieces===null&&prices.sleeve.state==="APPROVED")prices.sleeve={state:"PACK_NOT_CONFIRMED",vnd:null};
  return {sku,name,usableIdentity:errors.length===0,errors,outer,sleeve,prices};
 });
}
export function readCustomerQuoteGrid(grid){
 if(!Array.isArray(grid)||!grid.length||grid.length>5001||!grid.every(Array.isArray))throw new TypeError("Thiếu bảng báo giá khách");
 const required=new Map([[0,"MÃ SẢN PHẨM"],[1,"TÊN SẢN PHẨM"],[2,"QUY CÁCH"],[3,"GIÁ 1–9 THÙNG/BAO"],[4,"GIÁ TỪ 10 THÙNG/BAO"],[8,"QUY CÁCH BÁN LẺ"],[9,"GIÁ BÁN LẺ THEO CÂY (ĐỒNG/CÂY)"]]);
 for(const [i,label] of required){if(text(grid[0][i]).normalize("NFC").replace(/\s+/g," ").replace(/[–—-]/g,"-").toUpperCase()!==label.replace(/[–—-]/g,"-"))throw new RangeError("Sai tiêu đề hoặc cột bảng báo giá khách");}
 const rows=[],unmapped=[];
 grid.slice(1).forEach((r,index)=>{
  const sku=keyOf(r[0]),name=text(r[1]);
  if(!validKey(sku)){
   if(/\d+\s*cái\s*\//i.test(text(r[2]))||positive(r[3])||positive(r[4])||positive(r[9]))unmapped.push({rowOffset:index+1,reason:"MISSING_OR_INVALID_SKU"});
   return;
  }
  rows.push({sku,name,outerPack:r[2],standardPriceVnd:r[3],bulkPriceVnd:r[4],sleevePack:r[8],sleevePriceVnd:r[9]});
 });
 return {rows,unmapped};
}