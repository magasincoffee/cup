// Pure business rules. No persistence, network, production configuration or customer data.
const units = Object.freeze(["CARTON","SLEEVE","PIECE"]);
const print = Object.freeze({AWAITING_ART:["AWAITING_APPROVAL"],AWAITING_APPROVAL:["AWAITING_ART","READY_TO_PRINT"],READY_TO_PRINT:["PRINTING"],PRINTING:["QUALITY_CHECK"],QUALITY_CHECK:["PRINTING","READY_TO_SHIP"],READY_TO_SHIP:[]});
function int(n,label,min=0){if(!Number.isSafeInteger(n)||n<min)throw new RangeError(label);return n;}
function metrics(p){
 const cartons=p.piecesPerCarton==null?null:int(p.piecesPerCarton,"Quy cách thùng/bao",1);
 const sleeves=p.piecesPerSleeve==null?null:int(p.piecesPerSleeve,"Quy cách cây",1);
 if(cartons!==null && sleeves!==null && (sleeves>cartons || cartons%sleeves))throw new RangeError("Quy cách cây không khớp thùng/bao");
 return {CARTON:cartons,SLEEVE:sleeves,PIECE:1};
}
export function normalizeQuantity({unit,quantity,pack}){
 if(!units.includes(unit))throw new RangeError("Đơn vị không hợp lệ");
 const factor=metrics(pack)[unit];
 if(factor===null)throw new RangeError("Chưa xác nhận quy cách của đơn vị này");
 return int(int(quantity,"Số lượng phải nguyên dương",1)*factor,"Số cái vượt giới hạn",1);
}
export function countPhysical({cartons=0,sleeves=0,pieces=0,pack}){
 const counts=[cartons,sleeves,pieces].map(n=>int(n,"Số lượng kiểm đếm không hợp lệ"));
 return int(counts.reduce((sum,n,i)=>sum+(n?normalizeQuantity({unit:units[i],quantity:n,pack}):0),0),"Tổng kiểm đếm vượt giới hạn");
}
export function stockState({countedPieces,heldPieces=0,requestedPieces=0}){
 int(heldPieces,"Số giữ không hợp lệ");int(requestedPieces,"Số yêu cầu không hợp lệ");
 if(countedPieces==null)return {state:"UNKNOWN",availablePieces:null};
 int(countedPieces,"Số tồn không hợp lệ");
 if(heldPieces>countedPieces)return {state:"RECONCILE",availablePieces:null};
 const availablePieces=countedPieces-heldPieces;
 return {state:availablePieces<requestedPieces?"SHORT":"KNOWN",availablePieces};
}
export function wholesaleTier(cartons,threshold){
 return int(cartons,"Số thùng không hợp lệ",1)>=int(threshold,"Mốc sỉ không hợp lệ",1)?"BULK":"STANDARD";
}
export function allocateInbound({paidVnd,lines}){
 int(paidVnd,"Cước phải là số đồng nguyên không âm");
 if(!Array.isArray(lines)||!lines.length||lines.length>200)throw new RangeError("Phiếu cần có từ 1 đến 200 dòng");
 const sorted=[...lines].sort((a,b)=>a.lineId<b.lineId?-1:a.lineId>b.lineId?1:0);
 const seen=new Set();let total=0;
 for(const l of sorted){if(typeof l.lineId!=="string"||!l.lineId.trim()||seen.has(l.lineId))throw new RangeError("Mã dòng trống hoặc trùng");seen.add(l.lineId);total=int(total+int(l.cartons,"Số thùng/bao phải nguyên dương",1),"Tổng thùng vượt giới hạn",1);}
 const per=Math.floor(paidVnd/total); let remainder=paidVnd%total;
 return sorted.map(l=>{const extra=Math.min(l.cartons,remainder);remainder-=extra;return {lineId:l.lineId,cartons:l.cartons,freightVnd:per*l.cartons+extra};});
}
export function nextPrintStage({stage,next,approvedRevision,currentRevision,qualityPassed}){
 if(!Object.hasOwn(print,stage)||!print[stage].includes(next))throw new RangeError("Không được bỏ qua công đoạn in");
 if(next==="READY_TO_PRINT"||next==="PRINTING"||next==="READY_TO_SHIP"){
  if(typeof currentRevision!=="string"||!currentRevision.trim()||approvedRevision!==currentRevision)throw new RangeError("Mẫu hiện tại chưa được duyệt");
 }
 if(next==="READY_TO_SHIP"&&qualityPassed!==true)throw new RangeError("Chưa đạt kiểm hàng sau in");
 return next;
}