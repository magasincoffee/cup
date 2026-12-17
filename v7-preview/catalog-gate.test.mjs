import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCatalogGate,readCustomerQuoteGrid} from './catalog-gate.js';
const item={sku:'DEMO-700-01',name:'Ly mẫu 700 ml',outerPack:'1.000 cái/Thùng',sleevePack:'50 cái/cây',standardPriceVnd:500000,bulkPriceVnd:480000,sleevePriceVnd:30000};
const opts=(x)=>({signedOffBySku:new Map([[item.sku,x]])});
test('existing numeric prices are not approvals',()=>{const [a]=buildCatalogGate([item]);assert.equal(a.prices.standard.vnd,null);assert.equal(a.prices.standard.state,'UNAPPROVED');assert.equal(a.outer.state,'UNCONFIRMED');});
test('missing wholesale price does not become zero or another tier',()=>{const [a]=buildCatalogGate([{...item,bulkPriceVnd:null}],opts(item));assert.equal(a.prices.standard.vnd,500000);assert.deepEqual(a.prices.bulk,{vnd:null,state:'MISSING'});});
test('temporary sleeve conversion cannot become approved',()=>{const [a]=buildCatalogGate([{...item,sleevePack:'50 cái/cây (tạm tính)'}],opts({...item,sleevePack:'50 cái/cây (tạm tính)'}));assert.equal(a.sleeve.state,'TEMPORARY');assert.equal(a.prices.sleeve.vnd,null);});
test('price without corresponding confirmed package is held',()=>{const [a]=buildCatalogGate([item],opts({standardPriceVnd:item.standardPriceVnd}));assert.equal(a.prices.standard.state,'PACK_NOT_CONFIRMED');});
test('exact package and price approval works for carton and sleeve',()=>{const [a]=buildCatalogGate([item],opts(item));assert.equal(a.outer.pieces,1000);assert.equal(a.sleeve.pieces,50);assert.equal(a.prices.bulk.vnd,480000);assert.equal(a.prices.sleeve.vnd,30000);});
test('changing source price or pack invalidates stale approval',()=>{assert.equal(buildCatalogGate([{...item,standardPriceVnd:510000}],opts(item))[0].prices.standard.state,'UNAPPROVED');assert.equal(buildCatalogGate([{...item,outerPack:'2000 cái/Thùng'}],opts(item))[0].outer.state,'UNCONFIRMED');});
test('case and edge whitespace cannot disguise a duplicate',()=>{const list=buildCatalogGate([item,{...item,sku:' demo-700-01 '}],opts(item));assert.ok(list.every(a=>!a.usableIdentity&&a.errors.includes('DUPLICATE_SKU')&&a.prices.standard.vnd===null));});
test('different SKUs are not merged by same product name',()=>assert.equal(buildCatalogGate([item,{...item,sku:'DEMO-700-02'}]).filter(a=>a.usableIdentity).length,2));
test('unsupported formats and non-divisible conversions fail closed',()=>{const changed={...item,sleevePack:'60 cái/cây'};assert.equal(buildCatalogGate([changed],opts(changed))[0].sleeve.state,'PACK_MISMATCH');assert.equal(buildCatalogGate([{...item,outerPack:'20 cây'}])[0].outer.state,'UNSUPPORTED_FORMAT');});
test('source value must already be numeric, including exact integer VND',()=>{for(const p of ['500.000',-1,0,100.5])assert.equal(buildCatalogGate([{...item,standardPriceVnd:p}])[0].prices.standard.state,'INVALID');});

const headers=["MÃ SẢN PHẨM","TÊN SẢN PHẨM","QUY CÁCH","GIÁ 1–9 THÙNG/BAO","GIÁ TỪ 10 THÙNG/BAO","PHÍ SHIP","GIÁ 1–9 THÙNG/BAO","GIÁ BÁN LẺ (ĐỒNG/CÁI)","QUY CÁCH BÁN LẺ","GIÁ BÁN LẺ THEO CÂY (ĐỒNG/CÂY)"];
test('rejects wrong source columns rather than reading ship or supplier price as sale price',()=>{const shifted=[...headers];[shifted[3],shifted[5]]=[shifted[5],shifted[3]];assert.throws(()=>readCustomerQuoteGrid([shifted]));});
test('maps exact columns and reports rows carrying data with no valid SKU',()=>{const rows=[[...headers],["LY TRƠN","LY TRƠN"],["DEMO-01","Ly demo","1000 cái/Thùng",500000,480000,50000,550000,650,"50 cái/cây",33000],["","Hàng thiếu mã","1000 cái/Thùng",350000]];const result=readCustomerQuoteGrid(rows);assert.equal(result.rows[0].standardPriceVnd,500000);assert.equal(result.rows[0].sleevePriceVnd,33000);assert.deepEqual(result.unmapped,[{rowOffset:3,reason:"MISSING_OR_INVALID_SKU"}]);});

test('uses literal spaces, dashes and parentheses in valid SKU variants without merging them',()=>{
 const names=['UKP-32OZ PET-T','UKP-32OZ-PET-T','UKP-32OZ PET (S)'];
 const a=buildCatalogGate(names.map(sku=>({...item,sku})));
 assert.ok(a.every(x=>x.usableIdentity));assert.deepEqual(a.map(x=>x.sku),names);
});
